import {createHash,randomUUID} from 'node:crypto'
import {readdirSync,readFileSync,existsSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {parseFrontmatter,safeFileName,writeLocalFile} from './vault-sync.mjs'

const hash=s=>createHash('sha256').update(s).digest('hex')
const fields={school:'院校',department:'学院',program:'专业',code:'专业代码',direction:'方向与学习方式',year:'招生年度',line:'复试线',minimum:'拟录取初试最低分',single:'单科线及统计口径',interview:'复试日期',deadline:'材料截止日',source:'招生公告网址',verified:'人工核对日期',monitor:'自动检查'}
const sections={subjects:'初试科目',books:'参考书目',requirements:'招生要求',details:'复试安排',sources:'补充来源',notes:'我的备注'}
const key=r=>JSON.stringify([r.school,r.department,r.code,r.program,r.direction])
const strip=s=>String(s??'').trim()
function official(url){
 const u=new URL(url)
 if(u.protocol!=='https:'||u.port||u.username||u.password||!/(^|\.)(edu\.cn|chsi\.com\.cn|cas\.cn|ac\.cn|moe\.gov\.cn)$/.test(u.hostname))throw Error('自动检查仅支持教育机构、研招网等公开 HTTPS 网页。其他来源请记入补充来源。')
 return u.href
}
export async function getNotice(url,request=fetch){
 const res=await request(official(url),{redirect:'error',signal:AbortSignal.timeout(12000)})
 const type=res.headers.get('content-type')||''
 if(!res.ok||!/^text\/(html|plain)/i.test(type))throw Error('官网未返回可读正文，请打开原文核对（不自动解析 PDF）')
 const decoder=new TextDecoder(type.match(/charset=["']?([\w-]+)/i)?.[1]||'utf-8',{fatal:true})
 let html='',size=0
 for await(const chunk of res.body){
  if((size+=chunk.length)>2500000)throw Error('网页过大，请手动核对')
  html+=decoder.decode(chunk,{stream:true})
 }
 const text=(html+decoder.decode()).replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>|&nbsp;/gi,' ').replace(/\s+/g,' ').trim()
 if(text.length<50||/验证码|访问受限|Access Denied/i.test(text))throw Error('官网正文不足或需要人工验证')
 return text
}
function normalize(input){
 const r={}
 for(const f of [...Object.keys(fields),...Object.keys(sections)]){
  const v=strip(input[f])
  if(v.length>(sections[f]?8000:500)||(!sections[f]&&/[\r\n]/.test(v))||/^##\s/m.test(v))throw Error('请缩短字段并避免嵌入二级标题')
  r[f]=v
 }
 if(!r.school||!r.program||!/^20\d\d$/.test(r.year))throw Error('请填写院校、专业和四位招生年度')
 for(const f of ['line','minimum'])if(r[f]&&(!/^\d{1,3}(\.\d+)?$/.test(r[f])||+r[f]>500))throw Error('请填 0 到 500 之间的初试分数，未知留空')
 for(const f of ['deadline','interview','verified'])if(r[f]&&(!/^20\d\d-\d\d-\d\d$/.test(r[f])||!Number.isFinite(Date.parse(r[f]))||new Date(r[f]).toISOString().slice(0,10)!==r[f]))throw Error('请核实日期')
 if(r.source)r.source=official(r.source)
 if(!r.source&&r.monitor==='true')throw Error('请先登记需要检查的官网链接')
 r.monitor=r.monitor==='true'&&!!r.source
 if(r.verified&&!r.source&&!r.sources)throw Error('请补充已核对的来源')
 return r
}
const header=Object.keys(fields)
function decode(raw){
 const {meta,body}=parseFrontmatter(raw)
 if(meta.type!=='admissions'||!/^a_[0-9a-f-]{36}$/.test(meta.id||''))throw Error('档案类型或 ID 不正确')
 const form={}
 for(const f of header)form[f]=meta[f]
 const extra=[]
 for(const part of body.split(/^## /m)){
  const [title,...lines]=part.split('\n')
  const f=Object.keys(sections).find(x=>sections[x]===title.trim())
  if(f)form[f]=lines.join('\n')
  else if(part.trim()&&!part.startsWith('# '))extra.push('## '+part.trimEnd())
 }
 return {...normalize(form),id:meta.id,version:hash(raw),extra}
}
function encode(r,extra){
 return ['---','type: admissions','id: '+r.id,...header.map(f=>f+': '+JSON.stringify(r[f])),'---','','# '+r.year+' · '+r.school+' · '+r.program,'',...Object.entries(sections).map(([k,t])=>'## '+t+'\n\n'+r[k]+'\n'),...extra].join('\n')+'\n'
}
export function createAdmissions({dir,date,notice=getNotice}){
 const root=join(dir,'院校追踪')
 const errors=new Map(),inflight=new Map()
 let lastFiles=''
 let revision=0
 function scan(){
  if(!existsSync(root))return []
  if(lstatSync(root).isSymbolicLink())throw Error('院校目录不能是链接')
  return readdirSync(root,{withFileTypes:true}).filter(x=>x.isFile()&&x.name.endsWith('.md')).map(x=>{
   const path=join(root,x.name),raw=readFileSync(path,'utf8')
   try{return {...decode(raw),path,raw}}
   catch(e){return {file:x.name,error:e.message}}
  })
 }
 function status(r){
  const path=join(root,'.checks',r.id+'.json')
  const obj=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{}
  return obj.url===r.source?obj:{}
 }
 function fileRevision(){
  const stamp=existsSync(root)?readdirSync(root,{withFileTypes:true}).filter(x=>x.isFile()&&x.name.endsWith('.md')).map(x=>{
   const stat=lstatSync(join(root,x.name))
   return [x.name,stat.mtimeMs,stat.size]
  }):[]
  const next=JSON.stringify(stamp)
  if(next!==lastFiles){revision++;lastFiles=next}
  return revision
 }
 function list(){
  const all=scan()
  const rows=all.filter(r=>r.id).map(({path,raw,extra,...r})=>{
   const {checked,changed,excerpt,previous,digest}=status(r)
   return {...r,checked,changed,excerpt,previous,checkVersion:digest?hash(digest):"",error:errors.get(r.id),group:key(r)}
  }).sort((a,b)=>b.year-a.year||a.school.localeCompare(b.school,'zh'))
  return {rows,errors:all.filter(x=>!x.id),revision:fileRevision()}
 }
 function find(id){
  const hits=scan().filter(x=>x.id&&x.id===id)
  if(hits.length!==1)throw Error('档案不存在或 ID 重复，请检查院校追踪目录')
  return hits[0]
 }
 function save(input){
  const old=input.id?find(input.id):null
  if(old&&old.version!==input.version)throw Error('外部文件已修改，请保留草稿并重新读取')
  const r={...normalize(input),id:old?.id||'a_'+randomUUID()}
  if(scan().some(x=>x.id&&x.id!==r.id&&key(x)===key(r)&&x.year===r.year))throw Error('本专业该年度已存在，请编辑原档案或注明不同方向')
  const file=old?.path||join(root,safeFileName([r.school,r.program,r.year].join('-'))+'-'+r.id.slice(2,10)+'.md')
  if(old){
   // Keep a readable revision before an explicit form save.
   const backup=join(root,'.history',old.id+'-'+old.version+'.md')
   if(!existsSync(backup))writeLocalFile(dir,backup,old.raw,null)
  }
  writeLocalFile(dir,file,encode(r,old?.extra||[]),old?.raw??null)
  revision++
  errors.delete(r.id)
  return r.id
 }
 function cache(r,value){
  writeLocalFile(dir,join(root,'.checks',r.id+'.json'),JSON.stringify(value))
  revision++
 }
 async function check(id){
  if(inflight.has(id))return inflight.get(id)
  const r=find(id)
  if(!r.source)throw Error('先添加官网链接')
  const job=(async()=>{
   const text=await notice(r.source)
   if(find(id).source!==r.source)throw Error('来源已变更，请重新检查')
   const prev=status(r),digest=hash(text),baseline=prev.baseline||digest
   const excerpt=(text.match(/.{0,55}(?:复试|招生|参考书|报考|拟录取|初试|调整|变更).{0,100}/g)||[text]).join('\n').slice(0,2200)
   const result={url:r.source,baseline,digest,checked:date(),changed:baseline!==digest,excerpt,previous:prev.previous||excerpt}
   errors.delete(id)
   cache(r,result)
   return result
  })()
  inflight.set(id,job)
  try{return await job}catch(e){errors.set(id,e.message);revision++;throw e}finally{inflight.delete(id)}
 }
 const tried=new Map()
 async function poll(){
  for(const r of list().rows){
   if(!r.monitor||r.checked===date()||tried.get(r.id)===date())continue
   tried.set(r.id,date())
   try{await check(r.id)}catch(e){console.warn('[院校检查]',e.message)}
  }
 }
 function acknowledge(id,digest){
  const r=find(id),prev=status(r)
  if(!prev.digest||hash(prev.digest)!==digest)throw Error('检查结果已更新，请刷新后再确认')
  cache(r,{...prev,changed:false,baseline:prev.digest,previous:prev.excerpt})
 }
 return {list,save,check,poll,acknowledge,get revision(){return fileRevision()}}
}
