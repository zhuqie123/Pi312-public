import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readdirSync,readFileSync,lstatSync,renameSync,unlinkSync,watch,writeFileSync} from 'node:fs'
import {basename,join,relative,sep} from 'node:path'

export const HUMAN_SECTION='我的笔记与口诀'
export const MISTAKE_SECTION='错题与真题轨迹'
export const CONFUSABLE_SECTION='易混边界'
export const CORE_SECTION='核心要点'

const HUMAN_ALIASES=new Set(['我的笔记与口诀','个人笔记','个人口诀','我的笔记','我的个人理解与口诀','我的理解与口诀'])
const VAULT_TO_DIR={major:'专业课',foreign:'外语',politics:'政治'}
const DIR_TO_VAULT={'专业课':'major','外语':'foreign','政治':'politics'}

export const safeFileName=s=>String(s||'未命名').replace(/[\\/:*?"<>|\r\n]/g,'_').trim().slice(0,80).replace(/[. ]+$/,'')||'未命名'
const sha1=s=>createHash('sha1').update(String(s||''),'utf8').digest('hex')

export function parseFrontmatter(raw){
 const txt=String(raw||'').replace(/\r\n/g,'\n')
 if(!txt.startsWith('---\n'))return {meta:{},body:txt}
 const end=txt.indexOf('\n---\n',4)
 const endEof=end<0&&txt.endsWith('\n---')?txt.length-4:-1
 const closeAt=end>=0?end:endEof
 if(closeAt<0)return {meta:{},body:txt}
 const fmBlock=txt.slice(4,closeAt)
 const body=txt.slice(closeAt+(end>=0?5:4)).replace(/^\n+/,'')
 const meta=Object.create(null)
 for(const line of fmBlock.split('\n')){
  const m=line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/)
  if(!m)continue
  const k=m[1].trim()
  let v=m[2].trim()
  if(v.startsWith('[')&&v.endsWith(']')){
   try{meta[k]=JSON.parse(v)}catch{meta[k]=v.slice(1,-1).split(',').map(x=>x.trim().replace(/^["']|["']$/g,'')).filter(Boolean)}
  }else if(/^["'].*["']$/.test(v)){
   try{meta[k]=JSON.parse(v)}catch{meta[k]=v.slice(1,-1)}
  }else if(/^-?\d+$/.test(v)){
   meta[k]=Number(v)
  }else if(v==='true'||v==='false'){
   meta[k]=v==='true'
  }else{
   meta[k]=v
  }
 }
 return {meta,body}
}

function yamlVal(v){
 if(Array.isArray(v))return '['+v.map(x=>String(x).replace(/[\r\n,[\]]/g,' ').trim()).filter(Boolean).join(', ')+']'
 if(typeof v==='number'||typeof v==='boolean')return String(v)
 const s=String(v??'').replace(/\r?\n/g,' ').trim()
 if(!s)return ''
 if(/[:#[\]{}&*!|>'"%@`]/.test(s))return JSON.stringify(s)
 return s
}

export function serializeFrontmatter(meta,body){
 const lines=['---']
 for(const [k,v] of Object.entries(meta||{})){
  if(v===undefined||v===null||v==='')continue
  if(Array.isArray(v)&&!v.length)continue
  lines.push(`${k}: ${yamlVal(v)}`)
 }
 lines.push('---','')
 return lines.join('\n')+String(body||'').trim()+'\n'
}

export function extractWikiLinks(text){
 const out=[],seen=new Set()
 for(const m of String(text||'').matchAll(/\[\[([^\]|\r\n]+)(?:\|[^\]\r\n]+)?\]\]/g)){
  const name=m[1].trim()
  if(name&&!seen.has(name)){seen.add(name);out.push(name)}
 }
 return out
}

export function parseSections(body){
 const lines=String(body||'').replace(/\r\n/g,'\n').split('\n')
 const preamble=[]
 const sections=[]
 let cur=null
 for(const line of lines){
  const m=line.match(/^##\s+(.+?)\s*$/)
  if(m){
   if(cur)sections.push(cur)
   cur={title:m[1].trim(),lines:[]}
  }else if(cur){
   cur.lines.push(line)
  }else{
   preamble.push(line)
  }
 }
 if(cur)sections.push(cur)
 return {
  preamble:preamble.join('\n').trim(),
  sections:sections.map(s=>({title:s.title,content:s.lines.join('\n').trim()}))
 }
}

export function composeSections({preamble='',sections=[]}){
 const parts=[]
 if(preamble.trim())parts.push(preamble.trim())
 for(const s of sections){
  if(!s.title)continue
  parts.push(`## ${s.title}\n\n${String(s.content||'').trim()}`.trimEnd())
 }
 return parts.join('\n\n').trim()
}

export function getSectionContent(rawOrBody,sectionTitle){
 const {body}=parseFrontmatter(rawOrBody)
 const {sections}=parseSections(body)
 const hit=sections.find(s=>s.title===sectionTitle||(HUMAN_ALIASES.has(sectionTitle)&&HUMAN_ALIASES.has(s.title)))
 return hit?hit.content:''
}

// Edit only managed keys. Preserve comments, custom YAML and untouched Markdown.
function setHeader(raw,values){
 const txt=raw.replace(/\r\n/g,'\n')
 if(!txt.startsWith('---\n'))return serializeFrontmatter(values,txt)
 const end=txt.indexOf('\n---',4)
 if(end<0||!/^\n---(\n|$)/.test(txt.slice(end)))throw Error('文件头不完整，请检查 YAML 分隔符')
 const lines=txt.slice(4,end).split('\n')
 for(const [key,v] of Object.entries(values)){
  const i=lines.findIndex(x=>x.startsWith(key+':'))
  const line=key+': '+yamlVal(v)
  if(i<0){if(v!==''&&v!=null)lines.push(line)}
  else if(v===''||v==null)lines.splice(i,1)
  else lines[i]=line
 }
 return '---\n'+lines.join('\n')+txt.slice(end)
}

export function patchMarkdownSection(rawMd,{section,mode='append',content='',allowHumanWrite=false,marker=''}={}){
 const sec=String(section||'').trim()
 if(!sec||/[\r\n]/.test(sec)||!['append','replace'].includes(mode))throw Error('请指定有效区块和修改方式')
 const human=HUMAN_ALIASES.has(sec)
 if(human&&!allowHumanWrite)throw Error('人类主权区只允许学生本人编辑')
 const text=String(content||'').trim()
 if(/^\s*##\s+/m.test(text))throw Error('一次只能修改一个区块')
 const raw=String(rawMd).replace(/\r\n/g,'\n')
 const headings=[...raw.matchAll(/^##[ \t]+(.+?)\s*$/gm)]
 if(headings.filter(h=>h[1].trim()===sec).length>1)throw Error('存在同名区块，请先合并')
 const idx=headings.findIndex(h=>h[1].trim()===sec||(human&&HUMAN_ALIASES.has(h[1].trim())))
 if(idx<0)return text?raw.trimEnd()+'\n\n## '+sec+'\n\n'+text+'\n':raw
 const start=raw.indexOf('\n',headings[idx].index)
 const end=headings[idx+1]?.index??raw.length
 const old=start<0?'':raw.slice(start,end).trim()
 let next=text
 if(mode==='append'){
  if(marker)next=[...old.split('\n').filter(l=>!l.includes(marker)),text].filter(Boolean).join('\n')
  else if(!text||old.includes(text))return raw
  else next=[old,text].filter(Boolean).join('\n\n')
 }
 return raw.slice(0,start<0?raw.length:start)+'\n\n'+next+(end<raw.length?'\n\n':'\n')+raw.slice(end)
}

export function writeLocalFile(dir,file,content,expected){
 const segments=relative(dir,file).split(sep)
 if(segments.includes('..'))throw Error('文件超出资料目录')
 let p=dir
 for(const name of segments){
  p=join(p,name)
  try{if(lstatSync(p).isSymbolicLink())throw Error('请使用资料目录内的普通文件')}
  catch(e){if(e.code!=='ENOENT')throw e}
 }
 mkdirSync(join(file,'..'),{recursive:true,mode:0o700})
 const tmp=file+'.'+process.pid+'.tmp'
 writeFileSync(tmp,content,{mode:0o600,flag:'wx'})
 try{
  if(expected!==undefined&&(existsSync(file)?readFileSync(file,'utf8'):null)!==expected)throw Error('文件已在外部修改，请重新同步后再保存')
  renameSync(tmp,file)
 }finally{if(existsSync(tmp))unlinkSync(tmp)}
}

function walkMdFiles(rootDir){
 const out=[]
 if(!rootDir||!existsSync(rootDir))return out
 const visit=cur=>{
  let entries=[]
  try{entries=readdirSync(cur,{withFileTypes:true})}catch{return}
  for(const ent of entries){
   if(ent.name.startsWith('.')||ent.name.startsWith('_'))continue
   const full=join(cur,ent.name)
   if(ent.isDirectory())visit(full)
   else if(ent.isFile()&&ent.name.endsWith('.md'))out.push(full)
  }
 }
 visit(rootDir)
 return out
}

export function createVaultSync({dir,date,getProfile=null}){
 const kbRoot=join(dir,'知识库')
 const mistakesRoot=join(dir,'错题本')
 const plansRoot=join(dir,'规划')
 const writtenHashes=new Map()
 const nodePathByK=new Map()
 const watchers=[]
 let debounceTimer

 const vaultOfSubject=(subject,explicit='')=>{
  if(['major','foreign','politics'].includes(explicit))return explicit
  const s=String(subject||'').trim()
  const ep=typeof getProfile==='function'?getProfile():null
  const hit=(ep?.subjectPages||[]).find(p=>(p.subjects||[]).includes(s))
  if(hit)return hit.id
  if(/政治|马原|史纲|思法|毛中特|习思想/.test(s))return 'politics'
  if(/英语|日语|俄语|法语|德语|外语/.test(s))return 'foreign'
  return 'major'
 }

 let revision=0
 const revisionOf=t=>writtenHashes.get(nodePathByK.get(t.k))||''
 function safeWrite(filePath,content,base){
  const old=existsSync(filePath)?readFileSync(filePath,'utf8'):null
  const hash=sha1(content)
  if(old!==content){
   writeLocalFile(dir,filePath,content,base===undefined?old:base)
   revision++
  }
  writtenHashes.set(filePath,hash)
  return {file:filePath,written:old!==content}
 }
 function locate(topic){
  return nodePathByK.get(topic.k)||expectedNodePath(topic)
 }
 function expectedNodePath(topic){
  const v=vaultOfSubject(topic.subject,topic.vault)
  const vDir=VAULT_TO_DIR[v]||'专业课'
  const sDir=safeFileName(topic.subject||'未分类')
  const cDir=safeFileName(topic.chapter||'核心专题')
  return join(kbRoot,vDir,sDir,cDir,safeFileName(topic.name)+'.md')
 }

 function buildNodeMarkdown(topic,{wrongCount=0,mistakeLines=[]}={}){
  const v=vaultOfSubject(topic.subject,topic.vault)
  const meta={
   id:`k_${topic.k}`,
   title:topic.name,
   vault:VAULT_TO_DIR[v]||'专业课',
   subject:topic.subject||'未分类',
   chapter:topic.chapter||'核心专题',
   level:topic.level||'L2',
   mastery:topic.status||'未学',
   due:topic.count&&topic.due?topic.due:'',
   wrong_count:wrongCount,
   updated:date()
  }

  let baseBody=String(topic.markdown||topic.answer||'').trim()
  if(baseBody.startsWith('---\n'))baseBody=parseFrontmatter(baseBody).body
  if(!baseBody.includes('## ')){
   baseBody=`## ${CORE_SECTION}\n\n${baseBody||topic.prompt||'（待补充要点）'}`
  }
  // Preserve human notes section from topic.personal or existing disk file
  let full=serializeFrontmatter(meta,baseBody)
  const humanNote=String(topic.personal||'').trim()
  if(humanNote){
   full=patchMarkdownSection(full,{section:HUMAN_SECTION,mode:'replace',content:humanNote,allowHumanWrite:true})
  }
  if(mistakeLines.length){
   for(const {marker,line} of mistakeLines){
    full=patchMarkdownSection(full,{section:MISTAKE_SECTION,mode:'append',content:line,marker})
   }
  }
  return full
 }

 function syncNodeToDisk(topic,{wrongCount,body,personal,version}={}){
  if(!dir||!topic||topic.archived||topic.demoOnly)return ''
  let target=locate(topic)
  let raw=existsSync(target)?readFileSync(target,'utf8'):null
  if(raw!==null&&!nodePathByK.has(topic.k)&&parseFrontmatter(raw).meta.id!=='k_'+topic.k){
   target=target.slice(0,-3)+' (k_'+topic.k+').md'
   if(existsSync(target))throw Error('同名知识节点冲突，请检查文件')
   raw=null
  }
  if(version&&(!raw||sha1(raw)!==version))throw Error('文件已在外部修改，已保留编辑框草稿，请复制后重新同步')
  if(raw===null&&nodePathByK.has(topic.k))throw Error('节点已被移动或删除，请先同步')
  const meta={id:'k_'+topic.k,mastery:topic.status||'未学',due:topic.count?topic.due:'',updated:date()}
  if(wrongCount!=null)meta.wrong_count=wrongCount
  if(topic.last?.card)meta.fsrs=JSON.stringify(topic.last.card)
  if(body!==undefined)meta.chapter=topic.chapter||'核心专题'
  if(raw&&parseFrontmatter(raw).meta.id!=='k_'+topic.k)throw Error('文件 ID 与考点不一致，请先同步')
  if(raw&&writtenHashes.has(target)&&sha1(raw)!==writtenHashes.get(target))throw Error('请先同步外部编辑')
  let md=(raw??buildNodeMarkdown(topic,{wrongCount})).replace(/\r\n/g,'\n')
  if(body!==undefined){
   const header=md.startsWith('---\n')?md.slice(0,md.indexOf('\n---',4)+4):''
   md=header+'\n\n'+body.trim()+'\n'
  }
  if(personal!==undefined)md=patchMarkdownSection(md,{section:HUMAN_SECTION,mode:'replace',content:personal,allowHumanWrite:true})
  md=setHeader(md,meta)
  safeWrite(target,md,raw)
  nodePathByK.set(topic.k,target)
  return target
 }
 function readNodeFromDisk(topic){
  const file=nodePathByK.get(topic.k)||expectedNodePath(topic)
  if(!existsSync(file))return null
  const raw=readFileSync(file,'utf8')
  const {meta,body}=parseFrontmatter(raw)
  const parsed=parseSections(body)
  return {
   file,raw,meta,body,
   sections:parsed.sections.map(s=>s.title),
   wikilinks:extractWikiLinks(body),
   humanNote:getSectionContent(raw,HUMAN_SECTION)
  }
 }

 function patchNodeOnDisk(topic,{section,mode='append',content='',allowHumanWrite=false,marker=''}={}){
  let file=nodePathByK.get(topic.k)||expectedNodePath(topic)
  if(!existsSync(file))file=syncNodeToDisk(topic)
  if(!file||!existsSync(file))throw Error('无法定位知识节点文件')
  const raw=readFileSync(file,'utf8')
  if(parseFrontmatter(raw).meta.id!=='k_'+topic.k)throw Error('节点 ID 不一致，请同步后重试')
  const next=patchMarkdownSection(raw,{section,mode,content,allowHumanWrite,marker})
  const {meta,body}=parseFrontmatter(next)
  meta.updated=date()
  const finalMd=setHeader(next,{updated:date()})
  safeWrite(file,finalMd,raw)
  nodePathByK.set(topic.k,file)
  return {
   file,raw:finalMd,meta,body,
   wikilinks:extractWikiLinks(body),
   humanNote:getSectionContent(finalMd,HUMAN_SECTION)
  }
 }

 // File-Over-App: Reconcile external edits & newly dropped .md files from disk back into SQLite index!
 function reconcileFromDisk({book,getState}){
  if(!dir||!existsSync(kbRoot))return {scanned:0,updated:0,imported:0,wikiLinksByK:{}}
  const st=getState()
  const topics=st?.desk?.list||[]
  const byK=new Map(topics.map(t=>[t.k,t]))
  const byName=new Map(topics.filter(t=>!t.archived).map(t=>[t.name,t]))
  const files=walkMdFiles(kbRoot)
  // Rebuild stamped nodes before allocating IDs to loose Markdown files.
  const stamped=new Map()
  for(const file of files){
   const {id}=parseFrontmatter(readFileSync(file,'utf8')).meta
   if(typeof id!=='string'||!/^k_\d+$/.test(id))continue
   if(stamped.has(id))throw Error('重复节点 ID：'+id+'，请检查同名副本')
   stamped.set(id,file)
  }
  let updated=0,imported=0
  const wikiLinksByK={}

  const seen=new Set()
  for(const file of new Set([...stamped.values(),...files])){
   let raw=''
   try{raw=readFileSync(file,'utf8')}catch{continue}
   const h=sha1(raw)
   const rel=relative(kbRoot,file).split(sep)
   const vaultDir=rel[0]||''
   const folderVault=DIR_TO_VAULT[vaultDir]||'major'
   const folderSubj=rel.length>=3?rel[1]:''
   const folderChap=rel.length>=4?rel[2]:(rel.length===3?'核心专题':'')
   const fileStem=basename(file,'.md')
   const {meta,body}=parseFrontmatter(raw)
   const links=extractWikiLinks(body)

   // Resolve existing node by Frontmatter id (k_42) or title/filename
   let matched=null
   if(typeof meta.id==='string'&&/^k_\d+$/.test(meta.id)){
    matched=byK.get(Number(meta.id.slice(2)))||null
   }
   if(!matched&&!meta.id){
    const candidate=byName.get(String(meta.title||fileStem).trim())
    if(candidate&&candidate.subject===(meta.subject||folderSubj||candidate.subject)&&!seen.has(candidate.k)&&(!nodePathByK.has(candidate.k)||nodePathByK.get(candidate.k)===file))matched=candidate
   }
   if(matched&&seen.has(matched.k))throw Error('重复节点 ID：'+meta.id+'，请检查同名副本')
   if(matched)seen.add(matched.k)

   if(matched){
    nodePathByK.set(matched.k,file)
    if(links.length)wikiLinksByK[matched.k]=links
    const prevHash=writtenHashes.get(file)
    // Skip if file content matches what we just wrote
    if(prevHash===h)continue
    const curBody=String(matched.markdown||matched.answer||'').trim()
    const cleanBody=body.trim()
    const nextChap=String(meta.chapter||folderChap||matched.chapter||'').trim()
    const humanSec=getSectionContent(raw,HUMAN_SECTION)
    let changed=false
    if(cleanBody!==curBody||nextChap!==matched.chapter){
     book.action({kind:'markdown',k:matched.k,body:cleanBody,chapter:nextChap,skipDisk:true})
     changed=true
    }
    if(humanSec!==String(matched.personal||'').trim()){
     book.action({kind:'personal',k:matched.k,body:humanSec,skipDisk:true})
     changed=true
    }
    if(!meta.id)safeWrite(file,setHeader(raw,{id:'k_'+matched.k}),raw)
    else writtenHashes.set(file,h)
    if(changed)updated++
    revision++
   }else{
    // Brand-new .md file created externally (e.g. in Obsidian / Finder) -> auto-import!
    const name=String(meta.title||fileStem).trim().slice(0,60)
    const subject=String(meta.subject||folderSubj||'专业课').trim()
    const chapter=String(meta.chapter||folderChap||'核心专题').trim()
    const level=['L1','L2','L3'].includes(meta.level)?meta.level:'L2'
    const coreSec=getSectionContent(raw,CORE_SECTION)||body.trim()
    const humanSec=getSectionContent(raw,HUMAN_SECTION)
    const created=book.action({
     kind:'card',nodeK:/^k_\d+$/.test(meta.id)?Number(meta.id.slice(2)):undefined,
     subject,chapter,level,name,
     prompt:`请结合要点阐述「${name}」的核心边界`,
     answer:coreSec.slice(0,1200)||name,
     markdown:body.trim(),
     source:'本地 Markdown 导入',
     skipDisk:true
    })
    if(created?.k!=null){
     if(humanSec)book.action({kind:'personal',k:created.k,body:humanSec,skipDisk:true})
     const stamped=setHeader(raw,{title:name,vault:VAULT_TO_DIR[folderVault]||'专业课',subject,chapter,level,updated:date(),id:'k_'+created.k})
     safeWrite(file,stamped,raw)
     seen.add(created.k)
     revision++
     nodePathByK.set(created.k,file)
     if(links.length)wikiLinksByK[created.k]=links
     byName.set(name,{k:created.k,name,subject,chapter})
     imported++
    }
   }
  }
  return {scanned:files.length,updated,imported,wikiLinksByK}
 }

 // Generated views keep an independently edited original and a separate update.
 function writeProjection(file,body){
  const old=existsSync(file)?readFileSync(file,'utf8'):null
  const render=body.trimEnd()+'\n'
  const fresh=render+'<!-- pi312:'+sha1(render)+' -->\n'
  if(old!==null&&old.trimEnd()!==render.trimEnd()&&old!==fresh){
   const marker=old.match(/<!-- pi312:([a-f0-9]+) -->\s*$/)
   if(!marker||sha1(old.slice(0,marker.index))!==marker[1]){
    const candidate=join(dir,'.待合并',relative(dir,file))
    safeWrite(candidate,fresh)
    console.warn('[文件保留] '+relative(dir,file)+' 有外部修改，新版本位于 .待合并')
    return
   }
  }
  safeWrite(file,fresh,old)
 }

 function syncMistakeToDisk(m,topicName=''){
  if(!dir||!m)return ''
  try{
   const subDir=safeFileName(m.subject||'未分类')
   const snippet=safeFileName(m.stem.replace(/\s+/g,' ').slice(0,18)).replace(/[\[\]#^]/g,'_')
   const prefix='MB-'+String(m.id).padStart(3,'0')+'_'
   const preferred=join(mistakesRoot,subDir,prefix+snippet+'.md')
   const file=existsSync(preferred)?preferred:walkMdFiles(mistakesRoot).find(f=>basename(f).startsWith(prefix))||preferred
   const meta={
    id:`MB-${String(m.id).padStart(3,'0')}`,
    type:'mistake',
    vault:VAULT_TO_DIR[m.vault]||'专业课',
    subject:m.subject||'未分类',
    source:m.sourceLabel||m.sourceKind||'manual',
    cause:m.cause||'待归因',
    status:m.status||'active',
    wrong_count:m.wrongCount||1,
    high_conf:!!m.highConf,
    due:m.dueDay||'',
    topic:topicName?`[[${topicName}]]`:'',
    updated:m.updatedAt||date()
   }
   const bodyParts=[
    `## 题干与材料\n\n${m.stem}`+(m.options?.length?'\n\n'+m.options.map((o,i)=>`- **${'ABCD'[i]}**. ${o}`).join('\n'):''),
    `## 作答对比\n\n- **我的错答**：${m.myAnswer||'—'}\n- **正确答案**：${m.rightAnswer||'—'}`,
    ...(m.reason?['## 当时的判断依据\n\n'+m.reason]:[]),
    ...(m.trapNote?[`## 避坑边界\n\n> [!warning] ${m.cause||'错因'}\n> ${m.trapNote}`]:[]),
    ...(m.analysis?[`## 解析\n\n${m.analysis}`]:[]),
    ...(topicName?[`## 关联知识节点\n\n- [[${topicName}]]`]:[])
   ]
   writeProjection(file,serializeFrontmatter(meta,bodyParts.join('\n\n')))
   return file
  }catch(e){console.error('[文件同步]',e.message);return ''}
 }

 function removeMistakeFile(id){
  if(!dir||!existsSync(mistakesRoot))return
  const prefix=`MB-${String(id).padStart(3,'0')}_`
  for(const f of walkMdFiles(mistakesRoot)){
   if(basename(f).startsWith(prefix)){
    const backup=join(dir,'.回收站',String(Date.now()),relative(dir,f))
    writeLocalFile(dir,backup,readFileSync(f,'utf8'),null)
    unlinkSync(f)
    writtenHashes.delete(f)
   }
  }
 }

 const targetLine=t=>`- [${t.done?'x':' '}] ${t.subject?`**[${t.subject}]** `:''}${t.outcome} _（验收：${t.criterion}）_`
 // Accept changes to existing goal lines only if the previous generated text
 // can be reproduced exactly. Other edits stay on disk for manual merging.
 function reconcilePlanTargets(timetable){
  const {roadmap,weeklyRoadmap}=timetable.state()
  let updated=0
  for(const p of [...Object.values(roadmap),...Object.values(weeklyRoadmap)]){
   const file=p.week?join(plansRoot,'weeks',p.week+'.md'):join(plansRoot,p.month+'.md')
   if(!existsSync(file)||lstatSync(file).isSymbolicLink())continue
   const raw=readFileSync(file,'utf8')
   const text=raw.replace(/\r\n/g,'\n')
   const marker=text.match(/<!-- pi312:([a-f0-9]+) -->\s*$/)
   if(!marker||sha1(text.slice(0,marker.index))===marker[1])continue
   const lines=text.slice(0,marker.index).split('\n')
   const title=lines.indexOf(p.week?'## 本周掌握目标':'## 本月掌握目标')
   if(title<0)continue
   const start=title+2
   const goals=p.masteryTargets.map((t,i)=>{
    const m=lines[start+i]?.match(/^- \[([ xX])\] (?:\*\*\[([^\]]+)\]\*\* )?(.+) _（验收：(.+)）_$/)
    if(!m||m[3].length>220||m[4].length>180||(m[2]||'').length>18)return null
    lines[start+i]=targetLine(t)
    return {...t,subject:m[2]||'',outcome:m[3],criterion:m[4],done:m[1]!==' '}
   })
   if(goals.includes(null)||sha1(lines.join('\n'))!==marker[1])continue
   const next=text.slice(0,marker.index)
   const stamped=next+'<!-- pi312:'+sha1(next)+' -->\n'
   timetable.replaceTargets(p,goals)
   safeWrite(file,stamped,raw)
   updated++
  }
  return updated
 }

 function syncMonthlyPlanToDisk(mp){
  if(!dir||!mp?.month)return ''
  try{
   const file=join(plansRoot,`${mp.month}.md`)
   const meta={
    type:'monthly_plan',
    month:mp.month,
    phase:mp.phase||'',
    focus_subjects:mp.focusSubjects||[],
    calibrated_at:mp.calibratedAt||date()
   }
   const targetLines=(mp.masteryTargets||[]).map(targetLine)
   const examLines=[]
   if(mp.monthlyExam)examLines.push(`- **月考**（${mp.monthlyExam.date} · ${mp.monthlyExam.status==='done'?'已完成':'待考'}）：${mp.monthlyExam.title} — ${mp.monthlyExam.scope}${mp.monthlyExam.scoreNote?' ｜ 成绩：'+mp.monthlyExam.scoreNote:''}`)
   if(mp.stageExam)examLines.push(`- **阶段考**（${mp.stageExam.date} · ${mp.stageExam.status==='done'?'已完成':'待考'}）：${mp.stageExam.title} — ${mp.stageExam.scope}${mp.stageExam.scoreNote?' ｜ 成绩：'+mp.stageExam.scoreNote:''}`)
   const body=[
    `## 本月掌握目标\n\n${targetLines.join('\n')||'- （暂无）'}`,
    ...(examLines.length?[`## 考试节点\n\n${examLines.join('\n')}`]:[]),
    ...(mp.calibrationNote?[`## 校准记录\n\n${mp.calibrationNote}`]:[])
   ].join('\n\n')
   writeProjection(file,serializeFrontmatter(meta,body))
   return file
  }catch(e){console.error('[文件同步]',e.message);return ''}
 }

 function syncWeeklyPlanToDisk(wp){
  if(!dir||!wp?.week)return ''
  try{
   const file=join(plansRoot,'weeks',`${wp.week}.md`)
   const meta={type:'weekly_plan',week:wp.week,focus:wp.focus||'',updated:date()}
   const targetLines=(wp.masteryTargets||[]).map(targetLine)
   const chk=wp.weeklyCheck
   const body=[
    `## 本周掌握目标\n\n${targetLines.join('\n')||'- （暂无）'}`,
    ...(chk?[`## 周小测\n\n- **${chk.date}** · ${chk.title}（${chk.status==='done'?'已完成':'待测'}）：${chk.scope}${chk.scoreNote?' ｜ '+chk.scoreNote:''}`]:[])
   ].join('\n\n')
   writeProjection(file,serializeFrontmatter(meta,body))
   return file
  }catch(e){console.error('[文件同步]',e.message);return ''}
 }

 function syncCourseBriefToDisk(brief){
  if(!dir||!brief?.pageId||!brief.updatedAt)return ''
  try{
   const vDir=VAULT_TO_DIR[brief.pageId]||'专业课'
   const file=join(kbRoot,vDir,'_课程档案.md')
   const meta={type:'course_brief',page:brief.pageId,title:brief.courseTitle||'',exam_format:brief.examFormat||'',updated:brief.updatedAt}
   const secs=[]
   if(brief.questionTypes?.length)secs.push('## 题型与分值\n\n'+brief.questionTypes.map(q=>`- **${q.type}**：${[q.count,q.score,q.note].filter(Boolean).join(' · ')}`).join('\n'))
   if(brief.textbooks?.length)secs.push('## 主流教材\n\n'+brief.textbooks.map(t=>`- [${t.role||'参考'}] **${t.name}**${t.note?' — '+t.note:''}`).join('\n'))
   if(brief.sources?.length)secs.push('## 来源\n\n'+brief.sources.map(s=>`- [${s.title}](${s.url})`).join('\n'))
   writeProjection(file,serializeFrontmatter(meta,secs.join('\n\n')||'（待补充）'))
   return file
  }catch(e){console.error('[文件同步]',e.message);return ''}
 }

 function enrichTargetsWithKb(roadmap,weeklyRoadmap,topics,mistakeItems=[]){
  const activeTopics=(topics||[]).filter(t=>!t.archived)
  const wrongByK={}
  for(const m of mistakeItems)if(m.status==='active'&&m.topicK!=null)wrongByK[m.topicK]=(wrongByK[m.topicK]||0)+1
  const resolveLinks=target=>{
   const links=extractWikiLinks(target.outcome||'')
   const nodes=[]
   for(const nm of links){
    const matches=activeTopics.filter(x=>x.name===nm)
    const scoped=matches.filter(x=>x.subject===target.subject)
    const t=matches.length===1?matches[0]:scoped.length===1?scoped[0]:null
    if(t&&!nodes.some(n=>n.k===t.k)){
     nodes.push({k:t.k,name:t.name,status:t.status,wrongCount:t.wrongCount??wrongByK[t.k]??0,due:t.count?t.due:''})
    }
   }
   return nodes
  }
  const attachList=list=>(list||[]).map(t=>{
   const linkedNodes=resolveLinks(t)
   return linkedNodes.length?{...t,linkedNodes,allLinkedPassed:linkedNodes.length===extractWikiLinks(t.outcome).length&&linkedNodes.every(n=>n.status==='已通关'&&!n.wrongCount)}:t
  })
  const nextRm={}
  for(const [ym,mp] of Object.entries(roadmap||{}))nextRm[ym]={...mp,masteryTargets:attachList(mp.masteryTargets)}
  const nextWk={}
  for(const [wk,wp] of Object.entries(weeklyRoadmap||{}))nextWk[wk]={...wp,masteryTargets:attachList(wp.masteryTargets)}
  return {roadmap:nextRm,weeklyRoadmap:nextWk}
 }

 function collectVaultWikiLinks(topics){
  const active=(topics||[]).filter(t=>!t.archived&&!t.demoOnly)
  const byName=new Map()
  for(const t of active)byName.set(t.name,byName.has(t.name)?null:t)
  const map={}
  for(const t of active){
   const rawLinks=extractWikiLinks((t.markdown||t.answer||'')+'\n'+(t.personal||''))
   for(const nm of rawLinks){
    const target=byName.get(nm)
    if(!target||target.k===t.k)continue
    ;(map[t.k]??=[]).push({toK:target.k,name:target.name,subject:target.subject,evidence:'Markdown [[双链]]'})
    ;(map[target.k]??=[]).push({toK:t.k,name:t.name,subject:t.subject,evidence:`被 [[${t.name}]] 引用`})
   }
  }
  // Deduplicate per node
  for(const k of Object.keys(map)){
   const seen=new Set()
   map[k]=map[k].filter(x=>{if(seen.has(x.toK))return false;seen.add(x.toK);return true})
  }
  return map
 }

 function startWatcher(onExternalChange){
  if(watchers.length||!dir)return
  for(const root of [kbRoot,plansRoot]){
   mkdirSync(root,{recursive:true,mode:0o700})
   const watcher=watch(root,{recursive:true},(ev,fname)=>{
    if(fname&&(!String(fname).endsWith('.md')||basename(String(fname)).startsWith('_')))return
    clearTimeout(debounceTimer)
    debounceTimer=setTimeout(()=>{try{onExternalChange()}catch(e){console.error('[vault-sync]',e.message)}},350)
   })
   watcher.on('error',e=>console.error('[vault-watch]',e.message))
   watchers.push(watcher)
  }
 }
 function stopWatcher(){
  clearTimeout(debounceTimer)
  for(const watcher of watchers.splice(0))watcher.close()
 }

 return {
  reconcilePlanTargets,
  kbRoot,mistakesRoot,plansRoot,locate,revisionOf,get revision(){return revision},
  expectedNodePath,syncNodeToDisk,readNodeFromDisk,patchNodeOnDisk,reconcileFromDisk,
  syncMistakeToDisk,removeMistakeFile,syncMonthlyPlanToDisk,syncWeeklyPlanToDisk,syncCourseBriefToDisk,
  enrichTargetsWithKb,collectVaultWikiLinks,startWatcher,stopWatcher
 }
}
