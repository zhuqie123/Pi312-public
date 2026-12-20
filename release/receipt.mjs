import {createHash} from 'node:crypto'
import {readFileSync,createReadStream,writeFileSync} from 'node:fs'
import {basename} from 'node:path'
import {execFileSync} from 'node:child_process'
import {files} from '../web/release.js'

const path=process.argv[2]
const name=basename(path)
if(!Object.values(files).includes(name))throw Error('未知平台产物')
const {version}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)))
const run=(cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim()
switch(name){
 case files['linux-x64']:
  for(const [field,value] of [['Version',version],['Package','yanpi'],['Architecture','amd64']])
    if(run('dpkg-deb','-f',path,field)!==value)throw Error('DEB '+field+' 不匹配')
  break
 case files.android:{
  const info=run('aapt','dump','badging',path).split('\n')[0]
  if(!info.includes("name='com.zhuqie123.yanpi'")||!info.includes("versionName='"+version+"'"))throw Error('仅接受研pi正式包名和当前版本')
  const cert=run('apksigner','verify','--print-certs',path).match(/certificate SHA-256 digest: ([a-f0-9]{64})/i)?.[1]
  if(!cert||cert!==process.env.YANPI_ANDROID_CERT_SHA256?.toLowerCase())throw Error('请核实正式 Android 签名证书指纹')
  break
 }
 case files['win32-x64']:
  run('signtool','verify','/pa',path)
  break
 case files['darwin-arm64']:
 case files['darwin-x64']:
  run('xcrun','stapler','validate',path)
  run('spctl','--assess','--type',name.endsWith('.pkg')?'install':'open',...(name.endsWith('.dmg')?['--context','context:primary-signature']:[]),path)
  break
}
const hash=createHash('sha256')
for await(const chunk of createReadStream(path))hash.update(chunk)
writeFileSync(path+'.verified.json',JSON.stringify({name,version,sha256:hash.digest('hex')})+'\n')
