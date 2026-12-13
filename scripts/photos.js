// Public thumbnails for local previews only. No third-party photos in Git.
const fs = require('node:fs/promises')
const path = require('node:path')
const profiles = require('../profiles.json')
const dir = path.join(__dirname,'..','public','photos')
async function load(profile) {
  const file = path.join(dir, profile.slug+'.jpg')
  try { await fs.access(file); return } catch {}
  try {
    const response = await fetch(profile.photoSource,{signal:AbortSignal.timeout(9000)})
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/jpeg')) throw Error()
    await fs.writeFile(file, Buffer.from(await response.arrayBuffer()))
  } catch { console.warn('Нет портрета для '+profile.name+'. Покажем инициалы.') }
}
async function main(){
  await fs.mkdir(dir,{recursive:true})
  for (let i=0;i<profiles.length;i+=4) await Promise.all(profiles.slice(i,i+4).map(load))
}
main()
