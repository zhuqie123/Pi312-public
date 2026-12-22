import { readFileSync, writeFileSync, cpSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('./', import.meta.url))
const dest = resolve(process.argv[2] || join(root, 'dist'))
const bank = JSON.parse(readFileSync(join(root, '../ios/Sources/StudyCore/InterviewBank.json')))
if (bank.length !== 20 || !bank.every(q => q.text && q.points.length && q.seconds && q.followUp)) throw Error('Interview bank')
cpSync(join(root, 'web'), dest, {recursive:true})
// Keep the existing asset URL for cached clients and the download page.
cpSync(join(root,'../web/summit.svg'), join(dest,'hills.svg'))
// Render the landscape with the first offline frame in Android's embedded WebView.
if (process.argv.includes('--android')) {
  const sheet = join(dest, 'theme.css')
  const art = readFileSync(join(dest, 'hills.svg')).toString('base64')
  writeFileSync(sheet, readFileSync(sheet, 'utf8').replace('./hills.svg', 'data:image/svg+xml;base64,' + art))
}
const {version:appVersion} = JSON.parse(readFileSync(join(root,'../package.json')))
writeFileSync(join(dest,'bank.js'), 'const yanPiVersion = '+JSON.stringify(appVersion)+', bank = '+JSON.stringify(bank))
cpSync(join(root,'../web/release.js'), join(dest,'release.js'))
if (process.argv.includes('--with-account')) {
  const file=join(dest,'index.html')
  const page=readFileSync(file,'utf8')
  writeFileSync(file,page.replace('<!-- hosted-account -->', '<a href="./account/" aria-label="我的账号">账号</a>'))
}
const files = [...readdirSync(join(root, 'web')), 'bank.js','release.js','hills.svg'].sort()
const sw = readFileSync(join(root, 'sw.js'), 'utf8')
const hash = createHash('sha256').update(sw)
for (const file of files) hash.update(file).update(readFileSync(join(dest,file)))
const version = hash.digest('hex').slice(0,16)
writeFileSync(join(dest,'sw.js'), 'const version="'+version+'", files='+JSON.stringify(files)+'\n'+sw)
console.log('研pi', version, files.length, 'static assets')
