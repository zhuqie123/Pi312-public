// Prepare a publisher-controlled GitHub Release. No command here can make it public.
import { createHash } from 'node:crypto'
import { readFileSync,lstatSync,existsSync,createReadStream } from 'node:fs'
import { resolve,join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { files,project,newer } from '../web/release.js'

const {version}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)))
const [folder,action]=process.argv.slice(2)
if(!folder || (action && action!=='--draft'))throw Error('用法：node release/draft.mjs 发布目录 [--draft]')
if(!newer(version,'0.0.0'))throw Error('正式版本号无效')
const tag='v'+version
const assets=[]
const lines=[]
for(const name of Object.values(files)){
  const path=resolve(folder,name)
  if(!existsSync(path))continue
  const info=lstatSync(path)
  if(!info.isFile()||info.size<1||info.size>600*1024*1024)throw Error(name+' 安装包无效')
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(path))hash.update(chunk)
  const sha=hash.digest('hex')
  lines.push(sha+'  '+name)
  assets.push(path)
  if(action==='--draft'){
    // Keep unsigned CI output out of the official draft. These receipts detect
    // mix-ups in staging. They do not replace platform signature verification.
    const receipt=JSON.parse(readFileSync(path+'.verified.json','utf8'))
    if(receipt.sha256!==sha||receipt.version!==version||receipt.name!==name)throw Error(name+' 发布验证信息已失效')
  }
}
if(!assets.length)throw Error('没有可分发的正式安装包。内测 APK 和未签名 IPA 不参与发布。')
console.log(tag+'\n'+lines.join('\n'))
if(action==='--draft'){
  const notes=join(resolve(folder),'NOTES.md')
  if(!lstatSync(notes).isFile()||!readFileSync(notes,'utf8').trim())throw Error('请填写本版 NOTES.md')
  const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  execFileSync('gh',['release','create',tag,...assets,'--repo',project,'--target',sha,
    '--draft','--title','研pi '+tag,'--notes-file',notes],{stdio:'inherit'})
}
