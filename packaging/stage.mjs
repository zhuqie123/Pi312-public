import {copyFileSync,cpSync,writeFileSync,existsSync,mkdirSync,readdirSync,statSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const target=process.argv[2]
if(!target||existsSync(target))throw Error('Choose a new staging directory')
const core=resolve(target)
mkdirSync(core,{recursive:true})
// Package a clean npm ci tree, never the checkout or a student's data folder.
const include=[
 ...readdirSync(root).filter(n=>n.endsWith('.mjs')&&!n.endsWith('test.mjs')&&n!=='mock-fetch.mjs'),
 'web','agent-kit','shiye-clipper','outline.json','package.json','package-lock.json','THIRD_PARTY_NOTICES.md',
 'ios/Sources/StudyCore/InterviewBank.json','node_modules'
]
for(const name of include){
 cpSync(join(root,name),join(core,name),{recursive:true,filter:file=>!['.git','.bin','.cache','.DS_Store'].includes(file.split(/[/\\]/).at(-1))})
}
const bin=dirname(process.execPath)
const license=[join(bin,'LICENSE'),join(bin,'..','LICENSE'),join(bin,'..','share','doc','node','LICENSE')].find(f=>existsSync(f)&&statSync(f).isFile())
const to=join(core,'Node-LICENSE.txt')
if(license)copyFileSync(license,to)
else {
 const res=await fetch('https://raw.githubusercontent.com/nodejs/node/'+process.version+'/LICENSE')
 if(!res.ok)throw Error('Missing Node license')
 writeFileSync(to,await res.text())
}
console.log('Staged',core,process.platform,process.arch,process.version)
