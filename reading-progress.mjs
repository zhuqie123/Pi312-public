import {createHash,randomUUID} from 'node:crypto'
import {homedir} from 'node:os'
import {join,dirname,resolve} from 'node:path'
import {lstatSync,mkdirSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'

function defaultFolder(){
 if(process.env.PI312_PROGRESS_DIR)return resolve(process.env.PI312_PROGRESS_DIR)
 if(process.platform==='darwin')return join(homedir(),'Library','Mobile Documents','com~apple~CloudDocs','研pi进度')
 if(process.platform==='win32')return join(homedir(),'iCloudDrive','研pi进度')
 return null
}

const graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'})
function validOffset(body,n){
 return Number.isSafeInteger(n)&&n>=0&&n<body.length&&graphemes.segment(body).containing(n).index===n
}

// Each side owns one file. Receiving a newer position never echoes it back.
export function createReadingProgress({db,room,folder=defaultFolder()}){
 db.exec('CREATE TABLE IF NOT EXISTS reading_progress(key TEXT PRIMARY KEY,position INTEGER,time INTEGER,local INTEGER)')
 const get=db.prepare('SELECT position AS offset,time,local FROM reading_progress WHERE key=?')
 const put=db.prepare('INSERT OR REPLACE INTO reading_progress(key,position,time,local) VALUES(?,?,?,?)')
 const checkedFolder=()=>{
  if(!folder||!lstatSync(dirname(folder),{throwIfNoEntry:false})?.isDirectory())throw Error('请先在电脑开启 iCloud 云盘，或设置 PI312_PROGRESS_DIR。')
  if(!lstatSync(folder,{throwIfNoEntry:false}))mkdirSync(folder,{mode:0o700})
  if(!lstatSync(folder).isDirectory())throw Error('无法访问接力阅读文件夹。')
 }
 const enabled=()=>get.get('enabled')?.offset===1
 function exchange(mark,body){
  checkedFolder()
  const {key}=mark
  const own=join(folder,key+'.desktop.json')
  let latest=mark,ownTime=0
  for(const device of ['desktop','ios']){
   const path=join(folder,key+'.'+device+'.json')
   const info=lstatSync(path,{throwIfNoEntry:false})
   if(!info)continue
   if(!info.isFile()||info.size>512)throw Error('无效文件')
   const other=JSON.parse(readFileSync(path,'utf8'))
   if(other.version!==1||other.key!==key||!validOffset(body,other.offset)||
      !Number.isSafeInteger(other.time)||other.time<1||other.time>Date.now()+300000)throw Error('无效位置')
   if(device==='desktop')ownTime=other.time
   if(other.time>latest.time)latest=other
  }
  if(latest===mark&&mark.time>ownTime&&mark.local){
   const tmp=join(folder,'.'+randomUUID()+'.tmp')
   const {offset,time}=mark
   try{
    writeFileSync(tmp,JSON.stringify({version:1,key,offset,time}),{mode:0o600,flag:'wx'})
    renameSync(tmp,own)
   }catch(e){try{unlinkSync(tmp)}catch{}throw e}
  }
  return latest
 }
 return async function progress(p){
  if(p.op==='configure'){
   if(typeof p.enabled!=='boolean')throw Error('请指定接力阅读开关')
   if(p.enabled)checkedFolder()
   put.run('enabled',Number(p.enabled),0,1)
   return {enabled:enabled()}
  }
  if(p.op==='status')return {enabled:enabled()}
  if(!['load','save'].includes(p.op)||!/^(page|file):/.test(p.id))throw Error('不支持的资料')
  const doc=await room.handle({op:'read',id:p.id})
  if(!p.version||p.version!==doc.version)throw Error('资料已更新，请重新打开后再接续')
  const body=doc.body,key=createHash('sha256').update(body).digest('hex')
  const saved=get.get(key)
  const mark={key,offset:saved?.offset??0,time:saved?.time??0,local:saved?.local}
  if(p.op==='save'){
   if(!validOffset(body,p.offset)||!Number.isSafeInteger(p.time)||p.time<1||p.time>Date.now()+300000)throw Error('阅读位置无效')
   if(p.time>mark.time){
    mark.offset=p.offset;mark.time=p.time;mark.local=true
    put.run(key,p.offset,p.time,1)
   }
  }
  let latest=mark,warning
  if(enabled()){
   try{latest=exchange(mark,body)}catch{warning='共享进度暂不可用，已保留本机位置'}
   if(latest!==mark)put.run(key,latest.offset,latest.time,0)
  }
  return {enabled:enabled(),offset:latest.offset,time:latest.time,warning}
 }
}
