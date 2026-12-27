import {createUpdates} from './updates.mjs'
import {createReadingProgress} from './reading-progress.mjs'
import {createReadingRoom,readingPriorities} from './shiye.mjs'
import {teachingEvidence} from './teaching.mjs'
import {createAdmissions} from './admissions.mjs'
import {searchWeb,bibliography} from './network.mjs'
import {drills} from './drills.mjs'
import {createLearning,questionKey,practiceWindow} from './learning.mjs'
import {createReentry} from './reentry.mjs'
import {calendar} from './calendar.mjs'
import {createCourseRegistry} from './course-registry.mjs'
import {createCourseBriefs} from './course-briefs.mjs'
import {createExamProfiles} from './exam-profiles.mjs'
import {scheduler} from './scheduler.mjs'
import {harness} from './harness.mjs'
import {study,scan,calculate} from './study.mjs'
import {qbank,importPaper} from './qbank.mjs'
import {createMistakeBook} from './mistakes.mjs'
import {createRecall} from './recall.mjs'
import {createVaultSync,MISTAKE_SECTION} from './vault-sync.mjs'
import {analyzeUploadedSources,compileNodesBatch,autoCompileFromSources} from './kb-compiler.mjs'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {chmodSync,existsSync,mkdirSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs'
import {resolve,join,basename} from 'node:path'
import {randomUUID} from 'node:crypto'
import {notes,names,bank} from './lesson.mjs'
import {tutor,interviewCritique} from './agent.mjs'
import {createInterview} from './interview.mjs'
import {spawn} from 'node:child_process'
import {cards,guides} from './course.mjs'
names.push(...cards.map(c=>c.name))
bank.push(...cards.map(c=>c.questions))
const pack='研pi · 七科考点'
const rows312=guides.map((body,i)=>({id:-1-i,name:pack,loc:cards[i].subject+' / '+cards[i].name,body}))
const root=fileURLToPath(new URL('.',import.meta.url))
const dir=resolve(process.env.PI312_HOME||join(root,'个人数据'))
mkdirSync(dir,{recursive:true,mode:0o700})
const db=new DatabaseSync(join(dir,'study.sqlite'))
db.exec(`CREATE TABLE IF NOT EXISTS sources(id INTEGER PRIMARY KEY,name TEXT,loc TEXT,body TEXT);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,k INTEGER,q INTEGER,pick INTEGER,conf INTEGER,hint INTEGER,reason TEXT,day TEXT,due TEXT,streak INTEGER);
CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY,day TEXT,body TEXT)`)
const all=(sql,...p)=>db.prepare(sql).all(...p),run=(sql,...p)=>db.prepare(sql).run(...p)
if(!all('select * from sources limit 1').length)notes.forEach((s,i)=>run('insert into sources values(?,?,?,?)',i+1,'内置示范 · 实验心理学',names[i],s))
const date=(offset=0)=>{const d=new Date();d.setDate(d.getDate()+offset);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const registry=createCourseRegistry({dir})
const courseBriefs=createCourseBriefs({dir,date})
const profiles=createExamProfiles({db,all,run,date,registry})
const admissions=createAdmissions({dir,date})
const pollAdmissions=()=>admissions.poll().catch(e=>console.error('[admissions]',e.message))
setInterval(pollAdmissions,1800000).unref()
void pollAdmissions()
const vaultSync=createVaultSync({dir,date,getProfile:()=>profiles.get()})
const book=study({db,run,all,date,names,cards,notes,bank,dir,getProfile:()=>profiles.get(),vaultSync})
const qb=qbank({db,all,run,date})
const timetable=calendar({dir,date,db,all,run,getProfile:()=>profiles.get()})
const learning=createLearning({db,run,all,date})
const jobs=scheduler({db,all,run,date,getState:()=>state(),exportVault})
const searchAll=query=>{
 const q=String(query||'').trim().slice(0,120)
 if(!q)return []
 const files=[{name:pack,n:cards.length},...all('select name,count(*) as n from sources group by name order by min(id)')]
 return files.flatMap(f=>search(q,f.name).slice(0,2)).sort((a,b)=>b.score-a.score).slice(0,8)
}
const mistakes=createMistakeBook({db,all,run,date,getProfile:()=>profiles.get()})
const recall=createRecall({db,all,run,date,book,mistakes,onTopic:k=>{
 const topic=book.dashboard([]).list.find(t=>t.k===k)
 try{vaultSync.syncNodeToDisk(topic)}catch(e){console.error('[抽背同步]',e.message)}
}})
const readingRoom=createReadingRoom({dir,all,date,mistakes,topics:()=>book.dashboard([]).list})
const readingProgress=createReadingProgress({db,room:readingRoom})
const practice=drills({readingRoom,db,all,run,date,tutor,searchAll,searchWeb,book})
const reentry=createReentry({db,all,run,date,bank})
const syncMistakeToVault=(m,unlink=false)=>{
 if(!m)return
 try{
  const desk=book.dashboard([])
  const activeTopics=desk.list.filter(t=>!t.archived&&!t.demoOnly)
  let topic=m.topicK!=null?activeTopics.find(t=>t.k===m.topicK):null
  if(!unlink&&!topic&&m.stem){
   const matches=activeTopics.filter(t=>(!m.subject||t.subject===m.subject)&&t.name.length>=2&&m.stem.includes(t.name))
   if(matches.length===1&&m.topicK==null)topic=matches[0]
  }
  if(topic&&m.topicK==null){
   run('update mistake_book set topic_k=? where id=?',topic.k,m.id)
   m.topicK=topic.k
  }
  const mistakeFile=unlink?'':vaultSync.syncMistakeToDisk(m,topic?.name||'')
  if(!unlink&&!mistakeFile)throw Error('无法写入错题文件')
  if(topic){
   const mbId=basename(mistakeFile,'.md')
   const wrongCount=all("select count(*) as n from mistake_book where status='active' and topic_k=?",topic.k)[0].n
   const line=unlink?'':m.status==='active'
    ? `- > [!warning] ${m.cause||'错题'} · [[${mbId}]]${m.wrongCount>=2?'（顽固×'+m.wrongCount+'）':''}：${m.trapNote||m.stem.replace(/\s+/g,' ').slice(0,68)}`
    : `- > [!tip] 已消灭 · [[${mbId}]]：${m.trapNote||m.stem.replace(/\s+/g,' ').slice(0,60)}`
   const patched=vaultSync.patchNodeOnDisk(topic,{section:MISTAKE_SECTION,mode:'append',content:line.replace(/[\r\n]+/g,' '),marker:'[[MB-'+String(m.id).padStart(3,'0')+'_'})
   // Keep Frontmatter wrong_count synced and refresh SQLite markdown mirror
   if(patched?.body){
    book.action({kind:'markdown',k:topic.k,body:patched.body,chapter:topic.chapter,skipDisk:true})
    const refreshed=book.dashboard([]).list.find(x=>x.k===topic.k)
    if(refreshed)vaultSync.syncNodeToDisk(refreshed,{wrongCount})
   }
  }
 }catch(e){console.error('[错题同步]',e.message)}
}
const syncPlansToVault=()=>{
 try{
  const cal=timetable.state()
  for(const mp of Object.values(cal.roadmap||{}))vaultSync.syncMonthlyPlanToDisk(mp)
  for(const wp of Object.values(cal.weeklyRoadmap||{}))vaultSync.syncWeeklyPlanToDisk(wp)
 }catch{}
}
const agentHarness=harness({readingRoom,root,dir,db,all,run,date,getState:()=>state(),book,qb,timetable,jobs,searchAll,exportVault,profiles,registry,courseBriefs,mistakes,admissions,vaultSync,syncMistakeToVault,syncPlansToVault})
try{
 const initEp=profiles.get()
 const initPrefs=book.rows('plan',1)[0]
 if(initEp.slotsConfirmed||initPrefs?.exam){
  agentHarness.kit.syncProfileFromSettings({
   examProfile:initEp.slotsConfirmed?initEp:null,
   examDate:initPrefs?.exam||''
  })
 }
}catch{}
function state(){
 const events=all('select * from events order by id desc')
 const schedule=names.map((name,k)=>{
 const last=events.find(e=>e.k===k)
 return {k,name,q:last?(last.q+1)%bank[k].length:0,due:last?.due||date(),streak:last?.streak||0,count:events.filter(e=>e.k===k).length}
 }).sort((a,b)=>a.due.localeCompare(b.due)||Number(!a.count)-Number(!b.count)||a.streak-b.streak||a.k-b.k)
 const desk=book.dashboard(schedule)
 for(const s of schedule)if(desk.list[s.k].last)s.due=desk.list[s.k].due
 const calendar=timetable.state(),summary=qb.summary(desk.list)
 const mbSnap=mistakes.stateSnapshot()
 const wrongByK=new Map(all(`select topic_k,count(*) as n,sum(wrong_count) as errors,
  max(high_conf) as high,min(nullif(due_day,'')) as due
  from mistake_book where status='active' and topic_k is not null group by topic_k`).map(m=>[m.topic_k,m]))
 for(const t of desk.list)t.wrongCount=wrongByK.get(t.k)?.n||0
 const wikiLinks=vaultSync.collectVaultWikiLinks(desk.list)
 for(const [kKey,arr] of Object.entries(wikiLinks)){
  const existing=summary.linksByK[kKey]||[]
  const seen=new Set(existing.map(x=>x.toK))
  summary.linksByK[kKey]=[...existing,...arr.filter(x=>!seen.has(x.toK))]
 }
 const enriched=vaultSync.enrichTargetsWithKb(calendar.roadmap,calendar.weeklyRoadmap,desk.list,mbSnap.items)
 calendar.roadmap=enriched.roadmap
 calendar.weeklyRoadmap=enriched.weeklyRoadmap
 const progress=learning.summary(desk,calendar,summary)
 progress.recall=recall.summary(desk)
 const practiceDays=practiceWindow(date)
 practice.annotate(calendar,progress,desk,practiceDays.add)
 for(let i=events.length-1;i>=0;i--){
  const e=events[i]
  practiceDays.add('builtin:'+e.k+':'+e.q,e.day,bank[e.k][e.q][2]===e.pick,e.hint)
 }
 calendar.practiceDays=practiceDays.days
 reentry.recommend(progress,desk,events)
 progress.reading=readingPriorities(desk,wrongByK,date())
 for(const e of events)(calendar.log[e.day]??=[]).push(names[e.k]+' · '+(bank[e.k][e.q][2]===e.pick?'答对':'答错'))
 const mc=publicModelConfig(),examProfile=profiles.get()
 return {admissions:admissions.list(),vaultRevision:vaultSync.revision,examProfile,examPresets:profiles.listPresets(),coursePacks:profiles.listCoursePacks(),courseBriefs:courseBriefs.getAll(),modulePresets:courseBriefs.presets,mistakes:mbSnap,learning:progress,calendar,tasks:jobs.state(),sessions:agentHarness.listSessions(),desk:{...desk,examProfile},qbank:summary,cards,pack,schedule,events:events.slice(0,60),total:events.length,today:date(),notes,bank,names,files:[{name:pack,n:cards.length},...all('select name,count(*) as n from sources group by name order by min(id)')],journal:all('select * from journal order by id desc limit 20'),hasKey:mc.hasSavedKey||mc.hasEnvKey,modelConfig:mc}
}
function attempt({k,q,pick,conf,hint,reason},exact=false){
 const s=state().schedule.find(r=>r.k===k)
 if(!s||!bank[k]?.[q]||(!exact&&s.q!==q)||![0,1,2].includes(pick)||![1,2,3].includes(conf))throw Error('题目已更新，请刷新')
 hint=!!hint||reentry.assisted('builtin:'+k+':'+q)
 const ok=bank[k][q][2]===pick
 if(!ok&&!String(reason||'').trim())throw Error('先记录选择理由')
 const prev=all('select * from events where k=? order by id desc limit 1',k)[0]
 const streak=ok&&!hint?s.streak+(prev?.day===date()?0:1):0
 db.exec('begin')
 try{
 const due=book.review(k,!ok?1:hint||conf===1?2:3,1,{high:!ok&&conf===3,ok,hint:!!hint,q,reason:String(reason||'').slice(0,800)})
 const event=run('insert into events(k,q,pick,conf,hint,reason,day,due,streak) values(?,?,?,?,?,?,?,?,?)',k,q,pick,conf,+!!hint,String(reason||'').slice(0,800),date(),due,streak)
 db.exec('commit')
 if(ok){
  const topic=book.dashboard([]).list.find(x=>x.k===k)
  if(topic)vaultSync.syncNodeToDisk(topic)
 }
 if(!ok){
  try{
   const [stem,optsStr,ansIdx,why]=bank[k][q]
   const optsArr=optsStr.split('|')
   const subj=k>=3&&cards[k-3]?cards[k-3].subject:'实验心理学'
   const rec=mistakes.record({
    fingerprint:`builtin:${k}:${q}`,sourceKind:'builtin',sourceLabel:'内置题 · '+names[k],
    subject:subj,stem,reason,options:optsArr,myAnswer:optsArr[pick]||String(pick),
    rightAnswer:optsArr[ansIdx]||String(ansIdx),analysis:why,topicK:k,highConf:conf===3
   })
   syncMistakeToVault(rec)
  }catch{}
 }
 return {due,ok,attemptId:Number(event.lastInsertRowid)}
 }catch(e){if(db.isTransaction)db.exec('rollback');throw e}
}
async function ingest(name,buf){
 if(name===pack||!name||name.length>180||/[\r\n]/.test(name))throw Error('文件名无效')
 let pages=[]
 if(/\.pdf$/i.test(name)){
 const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs')
 const task=pdf.getDocument({data:new Uint8Array(buf),useSystemFonts:true,cMapUrl:join(root,'node_modules/pdfjs-dist/cmaps/'),cMapPacked:true});const doc=await task.promise
 try{for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);pages.push((await page.getTextContent()).items.map(x=>x.str+(x.hasEOL?'\n':'')).join(''));page.cleanup()}}finally{await task.destroy()}
 }else if(/\.docx$/i.test(name)){const m=await import('mammoth');pages=[(await m.default.extractRawText({buffer:buf})).value]}
 else if(/\.(txt|md)$/i.test(name))pages=[new TextDecoder('utf-8',{fatal:true}).decode(buf)]
 else throw Error('仅支持 TXT、MD、PDF、DOCX')
 const rows=[]
 pages.forEach((p,i)=>{p=p.trim();for(let j=0;j<p.length;j+=720){rows.push([name,(name.toLowerCase().endsWith('.pdf')?'PDF 第 '+(i+1)+' 页 · ':'')+'片段 '+(j/720+1),p.slice(j,j+800)])}})
 if(!rows.length)throw Error('未读到文字，扫描件请先 OCR')
 if(all('select id from sources where name=? limit 1',name).length)throw Error('同名资料已存在，请先改名')
 db.exec('begin')
 try{for(const r of rows)run('insert into sources(name,loc,body) values(?,?,?)',...r);db.exec('commit')}catch(e){db.exec('rollback');throw e}
 return {n:rows.length,blank:pages.filter(x=>!x.trim()).length}
}
function search(query,file){
 const words=new Set(query.toLowerCase().match(/[a-z0-9]+|[\u4e00-\u9fff]/g)||[])
 for(const m of query.matchAll(/(?=([\u4e00-\u9fff]{2,3}))/g)){words.add(m[1]);words.add(m[1].slice(0,2))}
 return (file===pack?rows312:all('select * from sources where name=?',file)).map(r=>{
 const t=r.body.toLowerCase();let score=0
 for(const w of words)if(t.includes(w))score+=w.length===1?0.1:w.length**2
 return {...r,score}
 }).filter(r=>r.score>=1||query.length<2).sort((a,b)=>b.score-a.score).slice(0,4)
}
function exportVault(){
 const folder=join(dir,'312-Vault');mkdirSync(folder,{recursive:true})
 const s=state(),tag=date()+'-'+randomUUID().slice(0,6)
 const pages=['01_输入页','02_输出页','03_任务页']
 const write=(n,body)=>{const title=pages[n]+'-'+tag;writeFileSync(join(folder,title+'.md'),'# '+pages[n].slice(3)+' · '+s.today+'\n\n'+pages.filter((_,i)=>i!==n).map(p=>'[['+p+'-'+tag+'|'+p.slice(3)+']]').join(' · ')+'\n\n'+body,{flag:'wx'})}
 const plain=x=>String(x).replace(/[<>[\]#!|]/g,'').replace(/\n/g,'\n> ')
 write(0,s.files.map(f=>'- '+plain(f.name)).join('\n')+'\n\n'+[...notes,...guides].map((x,i)=>'## '+names[i]+'\n'+x).join('\n\n')+'\n\n## 我的个人理解与口诀\n')
 write(1,all('select * from events order by id desc').map(e=>{const [q,o,a,why]=bank[e.k][e.q];return '## '+e.day+' · '+(a===e.pick?'答对':'错题')+'\n'+q+'\n\n我的选择：'+o.split('|')[e.pick]+' · '+(e.hint?'有提示':'无提示')+'\n\n理由：'+plain(e.reason)+'\n\n解析：'+why}).join('\n\n')+'\n\n'+all('select * from journal').map(j=>'## '+j.day+'\n> '+plain(j.body)).join('\n\n'))
 write(2,s.schedule.map(r=>'- [ ] '+r.due+' '+r.name+' · 已练 '+r.count+' 次').join('\n'))
 return {folder}
}
db.exec(`CREATE TABLE IF NOT EXISTS conversations(id INTEGER PRIMARY KEY,thread TEXT,day TEXT,question TEXT,answer TEXT,source TEXT);
 CREATE INDEX IF NOT EXISTS by_thread ON conversations(thread,id)`)
const threadRows=thread=>all('select * from conversations where thread=? order by id desc limit 30',thread).reverse()
const updates=createUpdates({dir})
const configFile=join(dir,'provider-config.json')
const PRESETS=new Set(['deepseek-flash','deepseek-v4-pro','deepseek-chat','custom'])
const maskKey=k=>{
 const s=String(k||'').trim()
 if(!s)return ''
 if(s.length<=8)return '已保存'
 return s.slice(0,4)+'…'+s.slice(-4)
}
function readSavedModel(){
 if(!existsSync(configFile))return {preset:'deepseek-flash',model:'',baseUrl:'',key:'',updatedAt:''}
 try{
  const j=JSON.parse(readFileSync(configFile,'utf8'))
  const preset=PRESETS.has(j?.preset)?j.preset:'deepseek-flash'
  const baseUrl=preset==='custom'?String(j?.baseUrl||'').trim():''
  const model=preset==='custom'?String(j?.model||'').trim():preset
  const key=String(j?.key||'').trim()
  return {preset,model,baseUrl,key,updatedAt:String(j?.updatedAt||'')}
 }catch{return {preset:'deepseek-flash',model:'',baseUrl:'',key:'',updatedAt:''}}
}
function publicModelConfig(){
 const saved=readSavedModel()
 const envBase=String(process.env.PI312_BASE_URL||'').trim()
 const envModel=String(process.env.PI312_MODEL||'').trim()
 const hasSavedKey=!!saved.key
 const hasEnvKey=!!process.env.DEEPSEEK_API_KEY
 const activeBase=saved.preset==='custom'?saved.baseUrl:(!hasSavedKey&&hasEnvKey?envBase:'')
 const activeModel=saved.model||envModel||'deepseek-flash'
 return {
  preset:saved.preset,
  model:activeModel,
  baseUrl:activeBase,
  hasSavedKey,
  hasEnvKey,
  envBaseUrl:envBase,
  keyHint:maskKey(saved.key),
  updatedAt:saved.updatedAt,
  source:hasSavedKey?'file':hasEnvKey?'env':'none'
 }
}
function saveModelConfig(p){
 if(p?.op==='clear'){
  if(existsSync(configFile))unlinkSync(configFile)
  const cfg=publicModelConfig()
  return {cleared:true,modelConfig:cfg,hasKey:cfg.hasSavedKey||cfg.hasEnvKey}
 }
 const prev=readSavedModel()
 const preset=PRESETS.has(p?.preset)?p.preset:'deepseek-flash'
 let baseUrl='',model=preset
 if(preset==='custom'){
  baseUrl=String(p?.baseUrl||'').trim()
  model=String(p?.model||'').trim()
  if(!/^https?:\/\/[^\s]+$/i.test(baseUrl))throw Error('自定义 Base URL 必须以 http:// 或 https:// 开头')
  if(!model||model.length>120||/[\r\n]/.test(model))throw Error('请填写有效的 Model ID')
 }
 const sameEndpoint=(prev.preset==='custom'?prev.baseUrl:'')===baseUrl
 const incomingKey=String(p?.key||'').trim()
 if(incomingKey&&/[\r\n]/.test(incomingKey))throw Error('API Key 格式无效')
 const nextKey=incomingKey||(sameEndpoint?prev.key:'')
 const next={preset,model,baseUrl,key:nextKey,updatedAt:date()}
 writeFileSync(configFile,JSON.stringify(next,null,2)+'\n',{encoding:'utf8',mode:0o600})
 try{chmodSync(configFile,0o600)}catch{}
 const cfg=publicModelConfig()
 return {saved:true,endpointChanged:!sameEndpoint&&!incomingKey&&!!prev.key,modelConfig:cfg,hasKey:cfg.hasSavedKey||cfg.hasEnvKey}
}
const secret=randomUUID()
function modelSettings(p){
 // Only use a saved or server-side credential with its matching configured endpoint.
 const saved=readSavedModel()
 const savedEndpoint=saved.preset==='custom'?saved.baseUrl:''
 const envEndpoint=String(process.env.PI312_BASE_URL||'').trim()
 const hasBase=Object.hasOwn(p,'baseUrl')
 const reqBase=hasBase?String(p.baseUrl||'').trim():undefined
 const reqKey=String(p.key||'').trim()
 const reqModel=String(p.model||'').trim()
 let key=reqKey||undefined
 let baseUrl=hasBase?reqBase:''
 if(!key){
  if(saved.key&&(!hasBase||reqBase===savedEndpoint)){
   key=saved.key
   if(!hasBase)baseUrl=savedEndpoint
  }else if(process.env.DEEPSEEK_API_KEY&&(!hasBase||reqBase===envEndpoint)){
   key=process.env.DEEPSEEK_API_KEY
   if(!hasBase)baseUrl=envEndpoint
  }
 }
 return {
  key,
  model:reqModel||(baseUrl===savedEndpoint?saved.model:'')||process.env.PI312_MODEL||'deepseek-flash',
  baseUrl
 }
}
const interview=createInterview({db,critique:input=>interviewCritique(input,modelSettings({}))})
const api=async(req,buf)=>{
 if(req.url==='/ocr')return scan(buf)
 if(req.url==='/import')return ingest(decodeURIComponent(req.headers.filename||''),buf)
 const p=JSON.parse(buf.toString()||'{}')
 if(['/ask','/side','/drills','/calendar'].includes(req.url)){
  Object.assign(p,modelSettings(p))
 }
 return dispatch(req.url,p)
}
async function dispatch(url,p,exact=false){
 switch(url){
 case '/recall':return recall.handle(p,book.dashboard([]))
 case '/reentry':return reentry.handle(p,state().learning.reentry,dispatch)
 case '/updates':return updates(p)
 case '/vault-version':return {kb:vaultSync.revision,admissions:admissions.revision}
 case '/interview':return interview(p)
 case '/reading-progress':return readingProgress(p)
 case '/reading':{
  if(p.op!=='check')return readingRoom.handle(p)
  if(p.day>date())return {scheduled:p.day}
  const t=book.dashboard([]).list.find(t=>t.k===p.k&&!t.archived&&!t.demoOnly)
  if(!t)throw Error('考点不存在或已归档，请在日历中调整复测任务')
  const question=learning.untried(p.k)
  if(question)return {question}
  const node=await readingRoom.handle({op:'read',id:'kb:'+t.k})
  return {node:{id:node.id,version:node.version,title:t.name,track:t.vault}}
 }
 case '/admissions':{
  let id=p.id
  if(p.op==='save')id=admissions.save(p)
  else if(p.op==='check')await admissions.check(id)
  else if(p.op==='acknowledge')admissions.acknowledge(id,p.checkVersion)
  else if(p.op!=='list')throw Error('不支持的院校操作')
  return {id,...admissions.list()}
 }
 case '/study':{
  const res=book.action({...p,humanEdit:true,skipDisk:false})
  if(p.kind==='plan'&&p.exam&&/^\d{4}-\d\d-\d\d$/.test(p.exam)){
   agentHarness.kit.syncProfileFromSettings({examDate:p.exam})
  }
  return res
 }
 case '/exam-profile':{
  const saved=profiles.save(p)
  let syncedExam=state().desk?.prefs?.exam||''
  if(p.examDate&&/^\d{4}-\d\d-\d\d$/.test(p.examDate)){
   const cur=state().desk.prefs
   book.action({kind:'plan',minutes:cur.minutes,energy:cur.energy,subject:'全部',exam:p.examDate,weights:{}})
   syncedExam=p.examDate
  }
  agentHarness.kit.syncProfileFromSettings({examProfile:saved,examDate:syncedExam})
  return {examProfile:saved,state:state()}
 }
 case '/course-briefs':{
  if(p.op==='get')return courseBriefs.get(p.pageId)
  if(p.op==='save'){const brief=courseBriefs.save(p.pageId,p);vaultSync.syncCourseBriefToDisk(brief);return {brief,state:state()}}
  if(p.op==='toggleModule')return {brief:courseBriefs.toggleModule(p.pageId,p.moduleId,p.enable),state:state()}
  if(p.op==='clear')return {brief:courseBriefs.clearBrief(p.pageId),state:state()}
  return {courseBriefs:courseBriefs.getAll(),modulePresets:courseBriefs.presets}
 }
 case '/course-packs':{
  if(p.op==='slice')return registry.loadSlice(p.courseId||'list',p.section||'overview')
  if(p.op==='save'){
   const saved=registry.saveCustom(p)
   if(p.mount!==false){
    const cur=profiles.get()
    profiles.save({mountedCourses:[...new Set([...(cur.mountedCourses||[]),saved.id])],subjects:[...new Set([...(cur.subjects||[]),...saved.subjects])]})
   }
   return {saved,coursePacks:profiles.listCoursePacks(),state:state()}
  }
  return {coursePacks:profiles.listCoursePacks()}
 }
 case '/model-config':return saveModelConfig(p)
 case '/paper-import':return importPaper(p,state().desk,db,all,run)
 case '/web-search':return {reply:bibliography(await searchWeb(p.query))}
 case '/drills':{
  if(p.op==='answer')p.assisted=!!p.assisted||reentry.assisted('drill:'+p.id)
  const res=await practice.handle(p,state().desk)
  if(p.op!=='answer'||!res?.recorded)return res
  const meta=JSON.parse(all('select meta from drills where id=?',p.id)[0].meta||'{}')
  const t=book.dashboard([]).list.find(x=>x.k===meta.topicK&&!x.archived)
  if(t&&res.firstAttempt){
   // A multiple-choice item alone supplies L1 evidence only.
   book.action({kind:'review',k:t.k,rating:res.correct?3:1,level:1,hint:res.assisted,response:res.pick,prompt:'AI 变式 · '+p.id})
  }
  if(meta.mistakeId&&res.firstAttempt&&!res.assisted&&res.correct===1){
   const m=mistakes.getById(meta.mistakeId)
   if(m?.status==='active'&&m.topicK===(meta.topicK??null)){
    const crossDay=m.updatedAt<date()
    if(crossDay)syncMistakeToVault(mistakes.review(m.id,{passed:true,variantPassed:true}))
    res.reviewMessage=crossDay?'原错题已通过跨日验收':'已答对，跨日独立通过后归档'
   }
  }
  if(res.correct===0){
   try{
    const dq=all('select * from drills where id=?',p.id)[0]
    if(dq){
     let m={};try{m=JSON.parse(dq.meta||'{}')}catch{}
     const v=m.track||'major'
     const node=book.dashboard([]).list.find(t=>t.k===m.topicK)
     const sub=node?.subject||(v==='foreign'?(m.subTrack==='en2'?'英语二':'英语一'):v==='politics'?'政治':(dq.scope.split(' · ')[0]||'专业课'))
     const rec=mistakes.record({
      fingerprint:`drill:${dq.id}`,sourceKind:'drill',reason:p.reason,sourceLabel:'AI 模拟 · '+dq.scope,
      vault:v,subject:sub,topicK:node?.k,stem:dq.body,myAnswer:res.pick,rightAnswer:String(res.solution||'').split(/\s+/)[0],
      analysis:res.solution||''
     })
     syncMistakeToVault(rec)
    }
   }catch{}
  }
  return res
 }
 case '/exam-attempt':{
  p.assisted=!!p.assisted||reentry.assisted('exam:'+p.key)
  const duplicate=all('select 1 from exam_evidence where request=?',p.request||'')[0]
  const check=Number.isInteger(p.readingK)&&!duplicate?learning.untried(p.readingK):null
  const res=learning.record(p)
  if(check&&p.key===check.key&&res.correct!=null){
   const links=JSON.parse(all('select kb_ks from exam_questions where id=?',p.id)[0].kb_ks)
   const topic=book.dashboard([]).list.find(t=>t.k===p.readingK&&!t.demoOnly&&!t.archived)
   if(topic&&links.length===1&&links[0]===topic.k){
    const review=book.action({kind:'review',k:topic.k,rating:res.correct?3:1,level:1,hint:!!res.assisted,response:res.pick,prompt:'研读复测 · '+check.label})
    res.reviewDue=review.due
   }
  }
  if(!duplicate&&res&&res.correct===0&&p.id){
   try{
    const eq=all('select * from exam_questions where id=?',Number(p.id))[0]
    if(eq){
     const ks=JSON.parse(eq.kb_ks)
     const rec=mistakes.record({
      fingerprint:`qbank:${res.fingerprint}`,sourceKind:'qbank',reason:res.reason,sourceLabel:`${eq.source} #${eq.qnum}`,
      subject:eq.subject||'',stem:eq.stem,options:JSON.parse(eq.options),topicK:ks.length===1?ks[0]:undefined,
      myAnswer:p.pick||'',rightAnswer:eq.answer||'',analysis:eq.explanation||''
     })
     syncMistakeToVault(rec)
    }
   }catch{}
  }
  return res
 }
 case '/mistakes':{
  if(p.op==='browse')return mistakes.handle(p)
  const prior=['update','delete'].includes(p.op)?mistakes.getById(p.id):null
  const res=mistakes.handle(p)
  if(prior&&prior.topicK!==res.item?.topicK)syncMistakeToVault(prior,true)
  if(p.op==='delete')vaultSync.removeMistakeFile(p.id)
  else if(res.item&&p.op!=='get')syncMistakeToVault(res.item)
  return {...res,state:state()}
 }
 case '/vault-sync':{
  const syncRes=vaultSync.reconcileFromDisk({book,getState:()=>state()})
  syncRes.plans=vaultSync.reconcilePlanTargets(timetable)
  return {...syncRes,state:state()}
 }
 case '/questions':return qb.query(p,state().desk.list).map(q=>({...q,key:questionKey(q)}))
 case '/kb-links':return qb.handleLink(p,state().desk.list)
 case '/kb-compile':{
  if(p.op==='analyze')return analyzeUploadedSources({all,examProfile:profiles.get(),vault:p.vault||'',subject:p.subject||'',sourceName:p.sourceName||''})
  if(p.op==='apply'){
   const res=compileNodesBatch({book,getState:state,qb,...p})
   return {...res,state:state()}
  }
  if(p.op==='auto'){
   const res=autoCompileFromSources({all,book,getState:state,qb,examProfile:profiles.get(),vault:p.vault||'',subject:p.subject||'',sourceName:p.sourceName||'',dryRun:!!p.dryRun})
   return {...res,state:state()}
  }
  throw Error('未知知识库编译操作')
 }
 case '/calc':return calculate(p)
 case '/lookup':{
 const query=String(p.query||'').trim().slice(0,120)
 if(!query)return []
 const matches=state().files.flatMap(f=>search(query,f.name).slice(0,2))
 return matches.sort((a,b)=>b.score-a.score).slice(0,8)
 }
 case '/calendar':{
  const res=await timetable.handle(p,p.key)
  if(['saveRoadmap','toggleTarget','recordExamResult','confirmCalibration','deleteMonth','saveWeek','toggleWeekTarget','recordWeekCheck','deleteWeek'].includes(p.op))syncPlansToVault()
  return res
 }
 case '/tasks':return jobs.handle(p)
 case '/sessions':return agentHarness.handleSessionOp(p)
 case '/harness/kit':return agentHarness.handleKitOp(p)
 case '/harness/abort':return agentHarness.abortRun(p.runId)
 case '/state':return state()
 case '/attempt':return attempt(p,exact)
 case '/search':return search(String(p.query).slice(0,240),p.file)
 case '/note':if(p.body?.trim())run('insert into journal(day,body) values(?,?)',date(),p.body.slice(0,12000));return {}
 case '/export':return exportVault()
 case '/thread':return threadRows(String(p.thread).slice(0,300))
 case '/side':{
 const thread=String(p.thread||'').slice(0,300), body=String(p.body||'').trim().slice(0,3200), question=String(p.question||'').trim().slice(0,2000)
 if(!thread||!body||!question)throw Error('请补充问题或卡片内容')
 const history=p.fresh?[]:threadRows(thread).filter(h=>h.id>Number(p.after||0)).slice(-3).map(h=>[h.question,h.answer])
 const refs=[{body},...(p.ids||[]).slice(0,3).map(i=>i<0?rows312[-i-1]:all('select * from sources where id=?',i)[0]).filter(Boolean)]
 const source=refs.map((r,i)=>'['+(i+1)+'] '+(i?r.name+' · '+r.loc:String(p.label||'当前卡片').slice(0,120))).join(' / ')
 const {answer}=await tutor({mode:p.hint?'线索':'随问',model:p.model,baseUrl:p.baseUrl,question,refs,history,key:p.key})
 const id=run('insert into conversations(thread,day,question,answer,source) values(?,?,?,?,?)',thread,date(),question,answer,source).lastInsertRowid
 return {id,day:date(),answer,question,source}
 }
 case '/ask':{
 const refs=p.ids.slice(0,4).map(i=>i<0?rows312[-i-1]:all('select * from sources where id=?',i)[0]).filter(Boolean)

 const t=state().desk.list.find(t=>t.k===p.k)
 const context=t&&p.context?{考点:t.name,目标:t.level,状态:t.status,下次复习:t.due,近期表现:book.rows('review').filter(e=>e.k===p.k).slice(0,3).map(e=>[e.day,e.level,e.rating,e.detail.cause||'',e.detail.high||false])}:null
 if(context&&['带学','精讲','错因'].includes(p.mode)){
  const kit=agentHarness.kit
  context.教学依据=teachingEvidence({topic:t,profile:kit.readDoc('profile'),learner:kit.readDoc('learnerState'),wrong:mistakes.list({topicK:t.k,limit:2}),mode:p.mode==='精讲'?'concept':'question'})
 }
 if(context&&p.mode!=='制卡')refs.unshift(t.k>=1000?{name:t.name,loc:t.source,body:t.answer}:t.k<3?{name:t.name,loc:'实验设计专题',body:notes[t.k]}:rows312[t.k-3])
 if(!refs.length)throw Error('请先检索并选择资料')
 const result=await tutor({context,mode:p.mode,model:p.model,baseUrl:p.baseUrl,question:p.question.slice(0,4000),key:p.key,history:p.history.slice(-6),refs})
 result.sources=refs.map((r,i)=>'['+(i+1)+'] '+r.name+' · '+r.loc).join(' / ')
 if(context)run('insert into journal(day,body) values(?,?)',date(),[t.name,p.mode,p.question,result.answer,result.solution,...refs.map(r=>r.name+' '+r.loc)].filter(Boolean).join('\n').slice(0,12000))
 return result
 }
 default:throw Error('未找到操作')
 }}
// Startup File-Over-App reconciliation + initial materialization + live watcher
function reconcileVault(){
 vaultSync.reconcileFromDisk({book,getState:()=>state()})
 vaultSync.reconcilePlanTargets(timetable)
}
try{
 reconcileVault()
 const st0=state()
 const activeMs=mistakes.list({status:'all',limit:200})
 for(const t of st0.desk.list){
  if(!t.archived&&!t.demoOnly&&!existsSync(vaultSync.locate(t))){
   vaultSync.syncNodeToDisk(t,{wrongCount:t.wrongCount})
  }
 }
 for(const m of activeMs){
  const tn=m.topicK!=null?(st0.desk.list.find(x=>x.k===m.topicK)?.name||''):''
  vaultSync.syncMistakeToDisk(m,tn)
 }
 syncPlansToVault()
 for(const br of Object.values(courseBriefs.getAll()||{}))if(br.updatedAt)vaultSync.syncCourseBriefToDisk(br)
}catch(e){console.error('[vault-sync init]',e?.message||e)}
vaultSync.startWatcher(reconcileVault)
const server=createServer(async(req,res)=>{
 const host='127.0.0.1:'+server.address().port
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'")
 if(req.headers.host!==host){res.writeHead(403);return res.end()}
 if(req.method==='GET'&&(req.url==='/vendor/three.module.js'||req.url==='/vendor/three.core.js')){
 res.setHeader('Content-Type','text/javascript;charset=utf-8');res.setHeader('Cache-Control','private, max-age=86400');return res.end(readFileSync(join(root,'node_modules/three/build',req.url.slice(8))))}
 if(req.method==='GET'&&['/','/summit.svg','/dashboard.js','/reentry.js','/recall.js','/path.js','/practice.js','/brain3d.js','/day.js','/studio.js','/harness.js','/app.js','/admissions.js','/interview.js','/reading.js','/style.css'].includes(req.url)){
 res.setHeader('Content-Type',({'/':'text/html','/summit.svg':'image/svg+xml','/dashboard.js':'text/javascript','/reentry.js':'text/javascript','/recall.js':'text/javascript','/practice.js':'text/javascript','/path.js':'text/javascript','/brain3d.js':'text/javascript','/day.js':'text/javascript','/studio.js':'text/javascript','/harness.js':'text/javascript','/reading.js':'text/javascript','/admissions.js':'text/javascript','/interview.js':'text/javascript','/app.js':'text/javascript','/style.css':'text/css'})[req.url]+';charset=utf-8')
 return res.end(readFileSync(join(root,'web',req.url==='/'?'index.html':req.url),'utf8').replace('__TOKEN__',secret))}
 if(req.method!=='POST'||req.headers['x-study']!==secret||req.headers.origin!=='http://'+host){res.writeHead(403);return res.end()}
 if(req.url==='/harness/stream'){
  let n=0,parts=[]
  for await(const b of req){n+=b.length;if(n>2*1024*1024){res.statusCode=400;return res.end('too large')}parts.push(b)}
  res.writeHead(200,{'Content-Type':'text/event-stream;charset=utf-8','Cache-Control':'no-store','Connection':'keep-alive'})
  const send=(ev,data)=>{if(!res.writableEnded)res.write('event: '+ev+'\ndata: '+JSON.stringify(data)+'\n\n')}
  try{
   const p=JSON.parse(Buffer.concat(parts).toString()||'{}')
   let marked=false
   await agentHarness.streamChat({
    runId:p.runId,sessionId:p.sessionId,message:p.message,
    ...modelSettings(p),
    uiContext:p.uiContext||null,
    mentionedKs:Array.isArray(p.mentionedKs)?p.mentionedKs:[],
    onEvent:(ev,data)=>{
     const ref=p.uiContext?.reentryRef
     if(!marked&&typeof ref==='string'&&p.uiContext?.hintBody&&
      (ev==='delta'&&data.text?.trim()||ev==='done'&&!data.aborted&&data.message?.content)){
      reentry.markHint(ref)
      marked=true
     }
     send(ev,data)
    }
   })
  }catch(e){send('error',{error:e.message||'请求失败'})}
  return res.end()
 }
 res.setHeader('Content-Type','application/json')
 try{let n=0,parts=[];for await(const b of req){n+=b.length;if(n>64*1024*1024)throw Error('单个文件最多 64 MB');parts.push(b)}
 res.end(JSON.stringify(await api(req,Buffer.concat(parts))))}catch(e){res.statusCode=400;res.end(JSON.stringify({error:['/ask','/side'].includes(req.url)?'调用失败，请检查密钥、网络、余额或资料选择。':e.message}))}
})
server.on('close',()=>{jobs.stop();vaultSync.stopWatcher()})
server.listen(Number(process.env.PORT??0),'127.0.0.1',()=>{
 const url='http://127.0.0.1:'+server.address().port
 console.log(url)
 if(!process.env.NO_OPEN)spawn(process.platform==='darwin'?'open':process.platform==='win32'?'explorer':'xdg-open',[url]).on('error',()=>{})
})

// A desktop window owns its child service. Close it when the launcher exits.
if(process.env.YANPI_LAUNCHER==='1'){
 process.stdin.on('end',()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),2500).unref()})
 process.stdin.resume()
}
