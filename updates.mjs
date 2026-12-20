import { join } from 'node:path'
import { homedir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync,writeFileSync } from 'node:fs'
import { mkdir,link,unlink } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { files,latestRelease,newer,releases } from './web/release.js'

const version=JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).version
const redirects=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'])
async function download(asset, target, fetcher) {
  const signal=AbortSignal.timeout(300000)
  let url=asset.url,response
  for(let n=0;n<4;n++){
    response=await fetcher(url,{redirect:'manual',credentials:'omit',signal})
    if(![301,302,303,307,308].includes(response.status))break
    await response.body?.cancel()
    const to=new URL(response.headers.get('location'))
    if(to.protocol!=='https:'||!redirects.has(to.hostname)||to.username||to.password||to.port)throw Error('不可信下载来源')
    url=to.href
  }
  if(response.status!==200 || !response.body)throw Error('下载失败')
  const temp=join(target,'.yanpi-'+randomUUID()+'.part')
  const hash=createHash('sha256')
  let size=0
  const verify=new Transform({transform(chunk,encoding,done){
    size+=chunk.length
    if(size>asset.size)return done(Error('文件过大'))
    hash.update(chunk)
    done(null,chunk)
  }})
  await mkdir(target,{recursive:true,mode:0o700})
  try{
    await pipeline(response.body,verify,createWriteStream(temp,{flags:'wx',mode:0o600}),{signal})
    if(size!==asset.size||hash.digest('hex')!==asset.sha256)throw Error('安装包校验失败')
    const location=join(target,asset.name)
    // Publishing a verified file via a hard link cannot overwrite an existing file.
    await link(temp,location)
    return location
  }finally{await unlink(temp).catch(()=>{})}
}

export function createUpdates({dir,platform=process.platform+'-'+process.arch,downloads=join(homedir(),'Downloads'),
  current=version,fetcher=fetch,clock=Date.now}){
  const settings=join(dir,'updates.json')
  let preferences={auto:false,last:0}
  try {
    const saved=JSON.parse(readFileSync(settings))
    preferences={auto:saved.auto===true,last:Number(saved.last)||0}
  }catch{}
  let available=null, checking=null, downloading=false
  function save(){writeFileSync(settings,JSON.stringify(preferences),{mode:0o600})}
  function state(){
    return {current,platform,supported:Object.hasOwn(files,platform),auto:preferences.auto,
      page:available?.page||releases,version:available?.version||null,
      asset:available?.assets[platform]||null,downloading}
  }
  async function check(){
    const next=await latestRelease(fetcher)
    available=next && newer(next.version,current)?next:null
    preferences.last=clock()
    save()
    return {...state(),published:!!next}
  }
  return async function updates(p={}){
    switch(p.op){
      case 'auto':
        if(typeof p.enabled!=='boolean')throw Error('设置无效')
        preferences.auto=p.enabled
        save()
        return state()
      case 'status':return state()
      case 'startup':
        if(!preferences.auto || (preferences.last && clock()-preferences.last<86400000))return state()
      // Fall through to the same validation as a manual check.
      case 'check':
        if(!checking)checking=check().catch(()=>{
          available=null
          throw Error('暂时无法核实正式版本，请检查网络后重试。')
        }).finally(()=>{checking=null})
        return checking
      case 'download':{
        const update=available
        const asset=update?.assets[platform]
        if(downloading)throw Error('正在下载安装包。')
        if(!asset||update.version!==p.version)throw Error('请重新检查更新。')
        downloading=true
        try{
          // Re-check the live publication in case the publisher withdrew the release.
          const fresh=await latestRelease(fetcher)
          const confirmed=fresh?.assets[platform]
          if(fresh?.version!==update.version || !confirmed || confirmed.sha256!==asset.sha256 || confirmed.size!==asset.size)
            throw Error('版本已变化')
          const location=await download(asset,join(downloads,'YanPi-'+update.version),fetcher)
          return {location,sha256:asset.sha256}
        }catch(error){
          if(error.code==='EEXIST')throw Error('此版本的下载目录已有同名文件。请移走原文件后重试。')
          throw Error('下载或校验未通过，未保存安装包。可稍后重试或前往发布页。')
        }finally{downloading=false}
      }
      default:throw Error('更新操作无效')
    }
  }
}
