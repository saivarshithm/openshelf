import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {parseSuggestion} from './parse-issue.mjs'
import {catalogs,github,validate} from './catalog.mjs'
import {inferLabel,slugifyIcon} from './add-app.mjs'
import {inspectPngBuffer} from './logos.mjs'

function requireField(ok,reason) {
  if (!ok) throw Error(reason)
}

export function checkApproval(event,current) {
  const {issue,repository,sender,label,action}=event
  requireField(action==='labeled' && label.name==='approve-app' && sender.type==='User' &&
    sender.id===repository.owner.id && repository.full_name==='saivarshithm/openshelf','Owner approval required')
  requireField(issue.user.type==='User' && !issue.pull_request && issue.state==='open' &&
    /^Suggest\b/i.test(issue.title) && /^- \[x\] I wrote and submitted this issue myself\./im.test(issue.body),
    'Expected an open human suggestion with the declaration checked')
  requireField(current.id===issue.id && current.state==='open' && !current.pull_request &&
    current.title===issue.title && current.body===issue.body &&
    current.labels.some(l=>l.name==='approve-app'),'Approval removed or suggestion changed. Review and reapply the label.')
}

function secureUrl(text) {
  requireField(typeof text==='string' && text.length<=500 && /^https:\/\//.test(text) &&
    !/[\s\\()<>|\[\]"`]/.test(text),'Provide a valid HTTPS link')
  const url=new URL(text)
  requireField(!url.username && !url.password && !url.port &&
    /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) && !/\.(local|internal|localhost)$/i.test(url.hostname),
    'Only public HTTPS hostnames are supported')
  return url
}

export function prepare(body) {
  const app=parseSuggestion(body)
  const os=app.platform
  requireField(Object.hasOwn(catalogs,os),'Specify Windows, macOS, iOS or Android')
  for (const [key,max] of [['name',80],['description',300],['category',40]]) {
    requireField(app[key] && app[key].length<=max && !/[\x00-\x1f<>|"\[\]`\\]/.test(app[key]),'Missing or invalid '+key)
  }
  const repo=github(app.source)
  requireField(repo && !repo.split('/').some(part=>/^\.+$/.test(part)),'Provide the canonical GitHub source URL')
  const website=secureUrl(app.website)
  requireField(website.hostname!=='github.com' || app.website.replace(/\/$/,'')===app.source,'Project must match the repository')
  const existing=Object.values(catalogs).flat().find(a=>a.source.toLowerCase()===app.source.toLowerCase())
  const icon=existing?.icon || slugifyIcon(app.name)
  requireField(icon && icon!=='index' && icon.length<=80 && (existing || !existsSync('site/icons/'+icon+'.png')),'Missing or conflicting icon ID')
  requireField(!catalogs[os].some(a=>a.name.toLowerCase()===app.name.toLowerCase() || a.icon===icon ||
    a.source.toLowerCase()===app.source.toLowerCase()),'Already listed on this platform')
  if (!existing) {
    const logo=secureUrl(app.logo)
    requireField(logo.hostname==='raw.githubusercontent.com' && logo.pathname.startsWith('/'+repo+'/') &&
      !logo.search && !logo.hash && /\.png$/i.test(logo.pathname),'Logo must be a raw PNG from the same GitHub repository')
  }
  const link=secureUrl(app.download)
  const store=(os==='ios' || os==='macos') && link.hostname==='apps.apple.com' && /\/id\d+/.test(link.pathname) ||
    os==='android' && link.hostname==='play.google.com' && link.pathname==='/store/apps/details' && link.searchParams.has('id')
  const release=app.download.startsWith(app.source+'/releases/download/')
  const publisher=website.hostname!=='github.com' && !['apps.apple.com','play.google.com'].includes(website.hostname) &&
    link.hostname===website.hostname
  requireField(release || store || publisher,'Use the reviewed publisher domain, official store or a GitHub release asset')
  const label=inferLabel(app.download)
  const allowed={windows:['exe','msi','msixbundle','zip'],macos:['dmg','pkg','zip'],ios:['ipa'],android:['apk']}
  if (release || !store && label!=='Get app') {
    requireField(allowed[os].includes(link.pathname.split('.').pop().toLowerCase()),'Wrong platform package')
  }
  const {name,category,description,source,download}=app
  return {os,repo,logo:existing?null:app.logo,release,license:app.license,
    entry:{name,category,description,website:app.website,source,download,label,icon}}
}

async function get(url,request) {
  const r=await request(url,{redirect:'error',signal:AbortSignal.timeout(12000)})
  requireField(r.ok,'Could not verify publisher data. HTTP '+r.status)
  return r
}

export async function verify(plan,request=fetch) {
  const base='https://api.github.com/repos/'+plan.repo
  const repo=await (await get(base,request)).json()
  requireField(repo.full_name?.toLowerCase()===plan.repo.toLowerCase() && !repo.archived && !repo.private,'Repository unavailable or archived')
  const id=repo.license?.spdx_id
  requireField(id && id!=='NOASSERTION' && (!plan.license || plan.license.toLowerCase()===id.toLowerCase()),
    'Supply a matching SPDX license or use manual review')
  const license=await (await get('https://api.github.com/licenses/'+encodeURIComponent(repo.license.key),request)).json()
  requireField(license.spdx_id===id && license.featured!==undefined && license.key!=='other','Unrecognized license')
  plan.entry.license=id
  if (plan.release) {
    const tag=decodeURIComponent(new URL(plan.entry.download).pathname.split('/')[5])
    requireField(tag && !/^\.+$/.test(tag),'Invalid release tag')
    const data=await (await get(base+'/releases/tags/'+encodeURIComponent(tag),request)).json()
    requireField(!data.draft && !data.prerelease && data.assets?.some(a=>a.browser_download_url===plan.entry.download),
      'Download does not match a published stable release asset')
  }
  if (!plan.logo) return
  const r=await get(plan.logo,request)
  const chunks=[]
  let size=0
  for await (const chunk of r.body) {
    size+=chunk.length
    requireField(size<=2*1024*1024,'Logo exceeds 2 MiB')
    chunks.push(chunk)
  }
  const png=Buffer.concat(chunks)
  const meta=inspectPngBuffer(png)
  requireField(meta && Math.min(meta.width,meta.height)>=32 && Math.max(meta.width,meta.height)<=4096 &&
    png.subarray(-8).toString('hex')==='49454e44ae426082','Expected a valid PNG between 32 and 4096 px')
  return png
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'))
  const current=JSON.parse(readFileSync(process.argv[2],'utf8'))
  checkApproval(event,current)
  if (process.argv[3]!=='--check') {
    const plan=prepare(event.issue.body)
    const png=await verify(plan)
    const {os,entry}=plan
    if (png) writeFileSync('site/icons/'+entry.icon+'.png',png,{flag:'wx'})
    const apps=validate([...catalogs[os],entry],os)
    writeFileSync(os+'/apps.json',JSON.stringify(apps,null,2)+'\n')
    if (png) writeFileSync('docs/LOGOS.md','\n- '+os+'/'+entry.icon+' — '+plan.logo+' (issue #'+event.issue.number+')\n',{flag:'a'})
  }
}
