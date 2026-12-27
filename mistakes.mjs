import {createHash} from 'node:crypto'

const CAUSES=new Set(['','概念混淆','细节漏记','方法误用','审题陷阱'])

function inferVault(subject='',explicit='',profile=null){
 if(['major','foreign','politics'].includes(explicit))return explicit
 const s=String(subject||'')
 const pages=profile?.subjectPages||[]
 const hit=pages.find(p=>(p.subjects||[]).includes(s))
 if(hit)return hit.id
 if(/政治|马原|史纲|思法|毛中特|习思想/.test(s))return 'politics'
 if(/英语|日语|俄语|法语|德语|外语/.test(s))return 'foreign'
 return 'major'
}

function makeFingerprint({fingerprint='',sourceKind='manual',subject='',stem=''}){
 if(fingerprint)return String(fingerprint).slice(0,120)
 const norm=String(stem||'').replace(/\s+/g,'').slice(0,160)
 return createHash('sha1').update(`${sourceKind}|${subject}|${norm}`).digest('hex').slice(0,20)
}

function rowToItem(r){
 let options=[]
 try{options=JSON.parse(r.options_json||'[]')}catch{}
 return {
  id:r.id,
  vault:r.vault||'major',
  subject:r.subject||'',
  sourceKind:r.source_kind||'manual',
  sourceLabel:r.source_label||'',
  stem:r.stem||'',
  options:Array.isArray(options)?options:[],
  myAnswer:r.my_answer||'',
  reason:r.reason||'',
  rightAnswer:r.right_answer||'',
  cause:r.cause||'',
  trapNote:r.trap_note||'',
  analysis:r.analysis||'',
  topicK:r.topic_k==null?null:Number(r.topic_k),
  highConf:!!r.high_conf,
  wrongCount:r.wrong_count||1,
  passStreak:r.pass_streak||0,
  status:r.status||'active',
  dueDay:r.due_day||'',
  createdAt:r.created_at||'',
  updatedAt:r.updated_at||''
 }
}

export function createMistakeBook({db,all,run,date,getProfile=null}){
 db.exec(`CREATE TABLE IF NOT EXISTS mistake_book(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fingerprint TEXT UNIQUE,
  vault TEXT NOT NULL DEFAULT 'major',
  subject TEXT NOT NULL DEFAULT '',
  source_kind TEXT NOT NULL DEFAULT 'manual',
  source_label TEXT NOT NULL DEFAULT '',
  stem TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  my_answer TEXT NOT NULL DEFAULT '',
  right_answer TEXT NOT NULL DEFAULT '',
  cause TEXT NOT NULL DEFAULT '',
  trap_note TEXT NOT NULL DEFAULT '',
  analysis TEXT NOT NULL DEFAULT '',
  topic_k INTEGER,
  high_conf INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 1,
  pass_streak INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  due_day TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS mb_status_due ON mistake_book(status,due_day);`)

 if(!all('pragma table_info(mistake_book)').some(c=>c.name==='reason'))db.exec("alter table mistake_book add column reason text not null default ''")

 const getById=id=>{
  const r=all('select * from mistake_book where id=?',Number(id))[0]
  return r?rowToItem(r):null
 }

 function record(input={}){
  const stem=String(input.stem||'').trim().slice(0,2400)
  if(!stem)throw Error('请填写错题题干或材料')
  const profile=typeof getProfile==='function'?getProfile():null
  const subject=String(input.subject||profile?.subjects?.[0]||'').trim().slice(0,48)
  const vault=inferVault(subject,input.vault||'',profile)
  const sourceKind=['manual','ocr','builtin','qbank','drill','chat'].includes(input.sourceKind)?input.sourceKind:'manual'
  const sourceLabel=String(input.sourceLabel||'').trim().slice(0,80)
  const options=Array.isArray(input.options)?input.options.map(x=>String(x||'').trim().slice(0,300)).filter(Boolean).slice(0,6):[]
  const reason=input.reason==='直接作答'?'':String(input.reason||'').trim().slice(0,500)
  const myAnswer=String(input.myAnswer||'').trim().slice(0,500)
  const rightAnswer=String(input.rightAnswer||'').trim().slice(0,500)
  const cause=CAUSES.has(String(input.cause||''))?String(input.cause||''):''
  const trapNote=String(input.trapNote||'').trim().slice(0,400)
  const analysis=String(input.analysis||'').trim().slice(0,1600)
  const topicK=Number.isInteger(Number(input.topicK))&&input.topicK!==''&&input.topicK!=null?Number(input.topicK):null
  const highConf=input.highConf?1:0
  const fp=makeFingerprint({fingerprint:input.fingerprint,sourceKind,subject,stem})
  const today=date(),nextDue=String(input.dueDay||date(1))
  const existing=all('select * from mistake_book where fingerprint=?',fp)[0]
  if(existing){
   run(`update mistake_book set
    vault=?,subject=?,source_label=case when ?!='' then ? else source_label end,
    reason=?,my_answer=case when ?!='' then ? else my_answer end,
    right_answer=case when ?!='' then ? else right_answer end,
    cause=case when ?!='' then ? else cause end,
    trap_note=case when ?!='' then ? else trap_note end,
    analysis=case when ?!='' then ? else analysis end,
    topic_k=coalesce(?,topic_k),
    high_conf=max(high_conf,?),
    wrong_count=wrong_count+1,
    pass_streak=0,
    status='active',
    due_day=?,
    updated_at=?
    where id=?`,
    vault,subject,sourceLabel,sourceLabel,reason,myAnswer,myAnswer,rightAnswer,rightAnswer,
    cause,cause,trapNote,trapNote,analysis,analysis,topicK,highConf,nextDue,today,existing.id
   )
   return {...getById(existing.id),merged:true}
  }
  const r=run(`insert into mistake_book(fingerprint,vault,subject,source_kind,source_label,stem,options_json,my_answer,right_answer,cause,trap_note,analysis,topic_k,high_conf,wrong_count,pass_streak,status,due_day,created_at,updated_at,reason)
   values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,0,'active',?,?,?,?)`,
   fp,vault,subject,sourceKind,sourceLabel,stem,JSON.stringify(options),myAnswer,rightAnswer,cause,trapNote,analysis,topicK,highConf,nextDue,today,today,reason
  )
  return {...getById(Number(r.lastInsertRowid)),merged:false}
 }

 function update(id,patch={}){
  const cur=getById(id)
  if(!cur)throw Error('找不到错题 #'+id)
  const profile=typeof getProfile==='function'?getProfile():null
  const subject=patch.subject!==undefined?String(patch.subject||'').trim().slice(0,48):cur.subject
  const vault=patch.vault!==undefined||patch.subject!==undefined?inferVault(subject,patch.vault||'',profile):cur.vault
  const cause=patch.cause!==undefined?(CAUSES.has(String(patch.cause||''))?String(patch.cause||''):cur.cause):cur.cause
  const trapNote=patch.trapNote!==undefined?String(patch.trapNote||'').trim().slice(0,400):cur.trapNote
  const analysis=patch.analysis!==undefined?String(patch.analysis||'').trim().slice(0,1600):cur.analysis
  const myAnswer=patch.myAnswer!==undefined?String(patch.myAnswer||'').trim().slice(0,500):cur.myAnswer
  const rightAnswer=patch.rightAnswer!==undefined?String(patch.rightAnswer||'').trim().slice(0,500):cur.rightAnswer
  const topicK=patch.topicK!==undefined?(patch.topicK==null||patch.topicK===''?null:Number(patch.topicK)):cur.topicK
  const highConf=patch.highConf!==undefined?(patch.highConf?1:0):(cur.highConf?1:0)
  const status=patch.status&&['active','mastered'].includes(patch.status)?patch.status:cur.status
  const dueDay=patch.dueDay!==undefined?String(patch.dueDay||''):(status==='mastered'?'':(cur.dueDay||date(1)))
  run(`update mistake_book set vault=?,subject=?,cause=?,trap_note=?,analysis=?,my_answer=?,right_answer=?,topic_k=?,high_conf=?,status=?,due_day=?,updated_at=? where id=?`,
   vault,subject,cause,trapNote,analysis,myAnswer,rightAnswer,topicK,highConf,status,dueDay,date(),cur.id)
  return getById(cur.id)
 }

 function review(id,{passed=true,variantPassed=false,note=''}={}){
  const cur=getById(id)
  if(!cur)throw Error('找不到错题 #'+id)
  const today=date()
  const trapNote=note?String(note).trim().slice(0,400):cur.trapNote
  if(!passed){
   run(`update mistake_book set wrong_count=wrong_count+1,pass_streak=0,status='active',due_day=?,trap_note=?,updated_at=? where id=?`,
    date(1),trapNote,today,cur.id)
   return getById(cur.id)
  }
  const nextStreak=cur.passStreak+1
  const mastered=variantPassed||nextStreak>=2
  const nextStatus=mastered?'mastered':'active'
  const nextDue=mastered?'':date(3)
  run(`update mistake_book set pass_streak=?,status=?,due_day=?,trap_note=?,updated_at=? where id=?`,
   nextStreak,nextStatus,nextDue,trapNote,today,cur.id)
  return getById(cur.id)
 }

 function remove(id){
  run('delete from mistake_book where id=?',Number(id))
  return {deleted:Number(id)}
 }

 function list({vault='',subject='',cause='',topicK=null,status='active',query='',highConfOnly=false,dueOnly=false,limit=80}={}){
  const clauses=[],args=[]
  if(Number.isInteger(topicK)){clauses.push('topic_k=?');args.push(topicK)}
  if(status&&status!=='all'){clauses.push('status=?');args.push(status)}
  if(vault&&vault!=='all'){clauses.push('vault=?');args.push(vault)}
  if(subject&&subject!=='全部'){clauses.push('subject=?');args.push(subject)}
  if(cause&&cause!=='全部'){clauses.push('cause=?');args.push(cause)}
  if(highConfOnly)clauses.push('high_conf=1')
  if(dueOnly){clauses.push("status='active' and due_day<>'' and due_day<=?");args.push(date())}
  const sql='select * from mistake_book'+(clauses.length?' where '+clauses.join(' and '):'')+' order by (status=\'active\') desc, high_conf desc, wrong_count desc, updated_at desc, id desc limit ?'
  args.push(Math.min(200,Math.max(1,Number(limit)||80)))
  let rows=all(sql,...args).map(rowToItem)
  const q=String(query||'').trim().toLowerCase()
  if(q)rows=rows.filter(r=>[r.subject,r.sourceLabel,r.stem,r.trapNote,r.cause,r.analysis].join(' ').toLowerCase().includes(q))
  return rows
 }

 // The dashboard snapshot is capped. Browse the whole book without sending
 // the full collection or rebuilding the rest of the study state on each page.
 function browse({vault='all',cause='全部',status='active',page=1,focusId}={}){
  const conditions=[],args=[]
  if(vault!=='all'){conditions.push('vault=?');args.push(vault)}
  if(cause!=='全部'){conditions.push('cause=?');args.push(cause)}
  const scope=conditions.length?conditions.join(' and '):'1'
  const today=date()
  const filters={
   active:"status='active'",mastered:"status='mastered'",
   high:"status='active' and high_conf=1",due:"status='active' and due_day<>'' and due_day<=?"
  }
  if(!Object.hasOwn(filters,status))throw Error('未知错题筛选条件')
  const cols=Object.entries(filters).map(([name,where])=>`count(*) filter(where ${where}) as ${name}`)
  const counts=all(`select ${cols.join(',')} from mistake_book where ${scope}`,today,...args)[0]
  const where=`${scope} and ${filters[status]}`
  if(status==='due')args.push(today)
  // Due work first. A first miss should not get buried by many repeat misses.
  const order=status==='mastered'?'updated_at desc,id desc':
   "nullif(due_day,'') asc nulls last,high_conf desc,wrong_count asc,id desc"
  const size=20
  if(Number.isSafeInteger(focusId)){
   const pos=all(`select pos from (select id,row_number() over(order by ${order}) pos
     from mistake_book where ${where}) where id=?`,...args,focusId)[0]?.pos
   if(pos)page=Math.ceil(pos/size)
  }
  const pages=Math.max(1,Math.ceil(counts[status]/size))
  page=Number.isSafeInteger(page)?Math.max(1,Math.min(pages,page)):1
  const items=all(`select * from mistake_book where ${where} order by ${order} limit ? offset ?`,
   ...args,size,(page-1)*size).map(rowToItem)
  return {items,counts,page,pages}
 }

 function stats(){
  const today=date()
  const rows=all('select * from mistake_book').map(rowToItem)
  const active=rows.filter(r=>r.status==='active')
  const mastered=rows.filter(r=>r.status==='mastered')
  const dueToday=active.filter(r=>r.dueDay&&r.dueDay<=today)
  const highConf=active.filter(r=>r.highConf)
  const stubborn=active.filter(r=>r.wrongCount>=2)
  const byVault={major:0,foreign:0,politics:0}
  const causeMap={},subjMap={}
  for(const r of active){
   byVault[r.vault]=(byVault[r.vault]||0)+1
   if(r.cause)causeMap[r.cause]=(causeMap[r.cause]||0)+1
   if(r.subject)subjMap[r.subject]=(subjMap[r.subject]||0)+1
  }
  const byCause=Object.entries(causeMap).sort((a,b)=>b[1]-a[1]).map(([cause,count])=>({cause,count}))
  const bySubject=Object.entries(subjMap).sort((a,b)=>b[1]-a[1]).map(([subject,count])=>({subject,count}))
  const topStubborn=[...active].sort((a,b)=>(b.highConf-a.highConf)||(b.wrongCount-a.wrongCount)).slice(0,3).map(r=>({
   id:r.id,vault:r.vault,subject:r.subject,cause:r.cause||'待归因',wrongCount:r.wrongCount,highConf:r.highConf,
   stem:r.stem.slice(0,68),trapNote:r.trapNote.slice(0,60),topicK:r.topicK
  }))
  return {
   total:rows.length,active:active.length,mastered:mastered.length,
   dueToday:dueToday.length,highConf:highConf.length,stubborn:stubborn.length,
   byVault,byCause,bySubject,topStubborn
  }
 }

 function handle(p={}){
  const op=p.op||'list'
  if(op==='browse')return browse(p)
  if(op==='list')return {items:list(p),stats:stats()}
  if(op==='stats')return stats()
  if(op==='get')return {item:getById(p.id)}
  if(op==='add'||op==='record')return {item:record(p),stats:stats()}
  if(op==='update')return {item:update(p.id,p),stats:stats()}
  if(op==='review')return {item:review(p.id,p),stats:stats()}
  if(op==='delete')return {...remove(p.id),stats:stats()}
  throw Error('未知错题本操作')
 }

 return {record,update,review,remove,list,stats,getById,handle,stateSnapshot:()=>({items:list({status:'all',limit:120}),stats:stats()})}
}
