import {searchWeb,bibliography} from './network.mjs'
import {drills} from './drills.mjs'
import {createLearning,questionKey} from './learning.mjs'
import {calendar} from './calendar.mjs'
import {scheduler} from './scheduler.mjs'
import {harness} from './harness.mjs'
import {study,scan,calculate} from './study.mjs'
import {qbank,importPaper} from './qbank.mjs'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {notes,names,bank} from './lesson.mjs'
import {tutor} from './agent.mjs'
import {spawn} from 'node:child_process'
import {cards,guides} from './course.mjs'
names.push(...cards.map(c=>c.name))
bank.push(...cards.map(c=>c.questions))
const pack='知返 · 七科考点'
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
const book=study({db,run,all,date,names,cards,notes,bank})
const qb=qbank({db,all})
const timetable=calendar({dir,date,db,all,run})
const learning=createLearning({db,run,all,date})
const jobs=scheduler({db,all,run,date,getState:()=>state(),exportVault})
const searchAll=query=>{
 const q=String(query||'').trim().slice(0,120)
 if(!q)return []
 const files=[{name:pack,n:cards.length},...all('select name,count(*) as n from sources group by name order by min(id)')]
 return files.flatMap(f=>search(q,f.name).slice(0,2)).sort((a,b)=>b.score-a.score).slice(0,8)
}
const practice=drills({db,all,run,date,tutor,searchAll,book})
const agentHarness=harness({root,dir,db,all,run,date,getState:()=>state(),book,qb,timetable,jobs,searchAll,exportVault})
function state(){
 const events=all('select * from events order by id desc')
 const schedule=names.map((name,k)=>{
 const last=events.find(e=>e.k===k)
 return {k,name,q:last?(last.q+1)%bank[k].length:0,due:last?.due||date(),streak:last?.streak||0,count:events.filter(e=>e.k===k).length}
 }).sort((a,b)=>a.due.localeCompare(b.due)||Number(!a.count)-Number(!b.count)||a.streak-b.streak||a.k-b.k)
 const desk=book.dashboard(schedule)
 for(const s of schedule)if(desk.list[s.k].last)s.due=desk.list[s.k].due
 const calendar=timetable.state(),summary=qb.summary(desk.list)
 const progress=learning.summary(desk,calendar,summary)
 practice.annotate(calendar,progress,desk)
 for(const e of events)(calendar.log[e.day]??=[]).push(names[e.k]+' · '+(bank[e.k][e.q][2]===e.pick?'答对':'答错'))
 return {learning:progress,calendar,tasks:jobs.state(),sessions:agentHarness.listSessions(),desk,qbank:summary,cards,pack,schedule,events:events.slice(0,60),total:events.length,today:date(),notes,bank,names,files:[{name:pack,n:cards.length},...all('select name,count(*) as n from sources group by name order by min(id)')],journal:all('select * from journal order by id desc limit 20'),hasKey:!!process.env.DEEPSEEK_API_KEY}
}
function attempt({k,q,pick,conf,hint,reason}){
 const s=state().schedule.find(r=>r.k===k)
 if(!s||s.q!==q||![0,1,2].includes(pick)||![1,2,3].includes(conf))throw Error('题目已更新，请刷新')
 const ok=bank[k][q][2]===pick
 if(!ok&&!String(reason||'').trim())throw Error('先记录选择理由')
 const prev=all('select * from events where k=? order by id desc limit 1',k)[0]
 const streak=ok&&!hint?s.streak+(prev?.day===date()?0:1):0
 db.exec('begin')
 try{
 const due=book.review(k,!ok?1:hint||conf===1?2:3,1,{high:!ok&&conf===3,ok,hint:!!hint,q,reason:String(reason||'').slice(0,800)})
 run('insert into events(k,q,pick,conf,hint,reason,day,due,streak) values(?,?,?,?,?,?,?,?,?)',k,q,pick,conf,+!!hint,String(reason||'').slice(0,800),date(),due,streak)
 db.exec('commit');return {due,ok}
 }catch(e){db.exec('rollback');throw e}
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
const secret=randomUUID()
function modelSettings(p){
 // Only use a server-side credential with the server's configured endpoint.
 const endpoint=process.env.PI312_BASE_URL||''
 return {
  key:p.key||(!p.baseUrl||p.baseUrl===endpoint?process.env.DEEPSEEK_API_KEY:undefined),
  model:p.model||process.env.PI312_MODEL||'deepseek-flash',
  baseUrl:p.baseUrl||(!p.key?endpoint:'')
 }
}
const api=async(req,buf)=>{
 if(req.url==='/ocr')return scan(buf)
 if(req.url==='/import')return ingest(decodeURIComponent(req.headers.filename||''),buf)
 const p=JSON.parse(buf.toString()||'{}')
 if(['/ask','/side','/drills','/calendar'].includes(req.url)){
  Object.assign(p,modelSettings(p))
 }
 switch(req.url){
 case '/study':return book.action(p)
 case '/paper-import':return importPaper(p,state().desk,db,all,run)
 case '/web-search':return {reply:bibliography(await searchWeb(p.query))}
 case '/drills':return practice.handle(p,state().desk)
 case '/exam-attempt':return learning.record(p)
 case '/questions':return qb.query(p,state().desk.list).map(q=>({...q,key:questionKey(q)}))
 case '/calc':return calculate(p)
 case '/lookup':{
 const query=String(p.query||'').trim().slice(0,120)
 if(!query)return []
 const matches=state().files.flatMap(f=>search(query,f.name).slice(0,2))
 return matches.sort((a,b)=>b.score-a.score).slice(0,8)
 }
 case '/calendar':return timetable.handle(p,p.key)
 case '/tasks':return jobs.handle(p)
 case '/sessions':return agentHarness.handleSessionOp(p)
 case '/harness/kit':return agentHarness.handleKitOp(p)
 case '/harness/abort':return agentHarness.abortRun(p.runId)
 case '/state':return state()
 case '/attempt':return attempt(p)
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
 if(context&&p.mode!=='制卡')refs.unshift(t.k>=1000?{name:t.name,loc:t.source,body:t.answer}:t.k<3?{name:t.name,loc:'实验设计专题',body:notes[t.k]}:rows312[t.k-3])
 if(!refs.length)throw Error('请先检索并选择资料')
 const result=await tutor({context,mode:p.mode,model:p.model,baseUrl:p.baseUrl,question:p.question.slice(0,4000),key:p.key,history:p.history.slice(-6),refs})
 result.sources=refs.map((r,i)=>'['+(i+1)+'] '+r.name+' · '+r.loc).join(' / ')
 if(context)run('insert into journal(day,body) values(?,?)',date(),[t.name,p.mode,p.question,result.answer,result.solution,...refs.map(r=>r.name+' '+r.loc)].filter(Boolean).join('\n').slice(0,12000))
 return result
 }
 default:throw Error('未找到操作')
 }}
const server=createServer(async(req,res)=>{
 const host='127.0.0.1:'+server.address().port
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'")
 if(req.headers.host!==host){res.writeHead(403);return res.end()}
 if(req.method==='GET'&&req.url==='/landscape.png'){
 res.setHeader('Content-Type','image/png');res.setHeader('Cache-Control','private, max-age=86400');return res.end(readFileSync(join(root,'web/landscape.png')))}
 if(req.method==='GET'&&(req.url==='/vendor/three.module.js'||req.url==='/vendor/three.core.js')){
 res.setHeader('Content-Type','text/javascript;charset=utf-8');res.setHeader('Cache-Control','private, max-age=86400');return res.end(readFileSync(join(root,'node_modules/three/build',req.url.slice(8))))}
 if(req.method==='GET'&&['/','/path.js','/practice.js','/brain3d.js','/day.js','/studio.js','/harness.js','/app.js','/style.css'].includes(req.url)){
 res.setHeader('Content-Type',({'/':'text/html','/practice.js':'text/javascript','/path.js':'text/javascript','/brain3d.js':'text/javascript','/day.js':'text/javascript','/studio.js':'text/javascript','/harness.js':'text/javascript','/app.js':'text/javascript','/style.css':'text/css'})[req.url]+';charset=utf-8')
 return res.end(readFileSync(join(root,'web',req.url==='/'?'index.html':req.url),'utf8').replace('__TOKEN__',secret))}
 if(req.method!=='POST'||req.headers['x-study']!==secret||req.headers.origin!=='http://'+host){res.writeHead(403);return res.end()}
 if(req.url==='/harness/stream'){
  let n=0,parts=[]
  for await(const b of req){n+=b.length;if(n>2*1024*1024){res.statusCode=400;return res.end('too large')}parts.push(b)}
  res.writeHead(200,{'Content-Type':'text/event-stream;charset=utf-8','Cache-Control':'no-store','Connection':'keep-alive'})
  const send=(ev,data)=>{if(!res.writableEnded)res.write('event: '+ev+'\ndata: '+JSON.stringify(data)+'\n\n')}
  try{
   const p=JSON.parse(Buffer.concat(parts).toString()||'{}')
   await agentHarness.streamChat({
    runId:p.runId,sessionId:p.sessionId,message:p.message,
    ...modelSettings(p),
    uiContext:p.uiContext||null,
    onEvent:send
   })
  }catch(e){send('error',{error:e.message||'请求失败'})}
  return res.end()
 }
 res.setHeader('Content-Type','application/json')
 try{let n=0,parts=[];for await(const b of req){n+=b.length;if(n>64*1024*1024)throw Error('单个文件最多 64 MB');parts.push(b)}
 res.end(JSON.stringify(await api(req,Buffer.concat(parts))))}catch(e){res.statusCode=400;res.end(JSON.stringify({error:['/ask','/side'].includes(req.url)?'调用失败，请检查密钥、网络、余额或资料选择。':e.message}))}
})
server.on('close',()=>jobs.stop())
server.listen(Number(process.env.PORT??0),'127.0.0.1',()=>{
 const url='http://127.0.0.1:'+server.address().port
 console.log(url)
 if(!process.env.NO_OPEN)spawn(process.platform==='darwin'?'open':process.platform==='win32'?'explorer':'xdg-open',[url]).on('error',()=>{})
})
