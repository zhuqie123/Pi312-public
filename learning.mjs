// Read model shared by the tutor, the agenda and the reminder service.
// Imported question row ids are transient: the importer rebuilds its table.
import {createHash} from 'node:crypto'
import {catalog} from './calendar.mjs'

// Feed each question's graded attempts in submission order. Only daily totals
// reach the dashboard. A same-day correction is useful, but not a delayed retry.
export function practiceWindow(date){
 const days=Array.from({length:14},(_,i)=>({day:date(i-13),right:0,miss:0,help:0,recovered:0}))
 const byDate=new Map(days.map(d=>[d.day,d]))
 const last=new Map(),recovered=new Map()
 function add(id,day,correct,assisted){
  if(correct==null||day>days.at(-1).day)return
  const bucket=byDate.get(day)
  const previous=last.get(id)
  if(bucket){
   bucket[assisted?'help':correct?'right':'miss']++
   if(correct&&!assisted&&previous?.miss&&previous.day<day){
    // Attribute each distinct item to its most recent successful return.
    const earlier=recovered.get(id)
    if(earlier)earlier.recovered--
    bucket.recovered++
    recovered.set(id,bucket)
   }
  }
  last.set(id,{day,miss:assisted?previous?.miss:!correct})
 }
 return {days,add}
}
export const units={
 'c0-6-1':[3,4],'c1-2-1':[5],'c1-4-1':[6],'c2-1-1':[7,8],'c3-2-1':[9,10],
 'c4-2-1':[0,1,2,11,12],'c5-1-1':[13],'c5-3-1':[14],'c6-2-1':[15],'c6-2-2':[16]
}
export function questionKey(q){
 return createHash('sha256').update(JSON.stringify([q.source,q.qnum,q.qtype,q.stem,
  typeof q.options==='string'?JSON.parse(q.options):q.options,q.answer])).digest('hex')
}
function canonical(value,count,type){
 const s=String(value||'').toUpperCase().replace(/[\s,，、]/g,'')
 const set=[...new Set(s)].sort()
 return s&&set.length===s.length&&set.every(c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0,count).includes(c))&&
  (type==='多选'||(type==='单选'&&s.length===1))?set.join(''):''
}
export function createLearning({db,run,all,date}){
 db.exec(`CREATE TABLE IF NOT EXISTS exam_evidence(
 id INTEGER PRIMARY KEY, fingerprint TEXT NOT NULL, day TEXT NOT NULL,
 source TEXT NOT NULL,qnum INTEGER,subject TEXT,qtype TEXT,pick TEXT,correct INTEGER,
 pending INTEGER,due TEXT,assisted INTEGER,request TEXT UNIQUE NOT NULL);
 CREATE INDEX IF NOT EXISTS exam_by_item ON exam_evidence(fingerprint,id)`)
 if(!all('pragma table_info(exam_evidence)').some(c=>c.name==='reason'))db.exec("alter table exam_evidence add column reason text not null default ''")
 function record({id,key,pick,request,assisted=false,reason=''}){
  if(typeof request!=='string'||!request||request.length>100)throw Error('请重新提交')
  const q=all('select * from exam_questions where id=?',id)[0]
  if(!q||questionKey(q)!==key)throw Error('题库已更新，请刷新后重新作答')
  const count=JSON.parse(q.options).length
  const answer=canonical(q.answer,count,q.qtype),choice=canonical(pick,count,q.qtype)
  if(!choice||!['多选','单选'].includes(q.qtype))throw Error('无法自动判定，请核对选项和答案来源')
  const prior=all('select * from exam_evidence where request=?',request)[0]
  if(prior){
   if(prior.fingerprint!==key||prior.pick!==choice)throw Error('提交内容发生变化')
   return prior
  }
  const last=all('select * from exam_evidence where fingerprint=? order by id desc limit 1',key)[0]
  const ok=choice===answer
  const pending=!!answer&&(!ok||assisted||Boolean(last?.pending&&last.due>date()))
  const due=pending?(last?.pending&&last.due>date()?last.due:date(1)):''
  const r=run('insert into exam_evidence(fingerprint,day,source,qnum,subject,qtype,pick,correct,pending,due,assisted,request,reason) values(?,?,?,?,?,?,?,?,?,?,?,?,?)',
   key,date(),q.source,q.qnum,q.subject,q.qtype,choice,answer?+ok:null,+pending,due,+!!assisted,request,String(reason||'').trim().slice(0,500))
  return all('select * from exam_evidence where id=?',r.lastInsertRowid)[0]
 }
 // Use only stored links, never the fuzzy search fallback, for a graded transfer check.
 function untried(k){
  const candidates=all(`select q.* from exam_questions q
   where q.qtype in ('单选','多选') and q.answer<>''
   and exists (select 1 from json_each(q.kb_ks) where value=?)
   order by json_array_length(q.kb_ks),q.id`,k)
  for(const q of candidates){
   if(!canonical(q.answer,JSON.parse(q.options).length,q.qtype))continue
   const key=questionKey(q)
   if(!all('select 1 from exam_evidence where fingerprint=? limit 1',key).length){
    return {id:q.id,key,label:q.source+' · 第 '+q.qnum+' 题'}
   }
  }
  return null
 }
 function summary(desk,calendar,bankSummary){
  const active=desk.list.filter(t=>!t.archived)
  const due=active.filter(t=>t.count&&t.due<=date()).sort((a,b)=>b.score-a.score)
  const recent=all('select * from exam_evidence order by id desc limit 60')
  const pending=all('select * from exam_evidence where id in (select max(id) from exam_evidence group by fingerprint) and pending=1 order by due,id')
  const ids=new Map()
  const ungraded=all('select * from exam_evidence where correct is null and id in (select max(id) from exam_evidence group by fingerprint) order by id desc')
  if(pending.length||ungraded.length)for(const q of all('select id,source,qnum,qtype,stem,options,answer from exam_questions'))ids.set(questionKey(q),q.id)
  const waiting=ungraded.map(r=>({key:r.fingerprint,id:ids.get(r.fingerprint)??null,label:r.source+' · '+r.qtype+' #'+r.qnum,pick:r.pick}))
  const retries=pending.map(r=>({id:ids.get(r.fingerprint)??null,key:r.fingerprint,label:r.source+' · '+r.qtype+' #'+r.qnum,subject:r.subject,due:r.due,pick:r.pick,correct:!!r.correct,assisted:!!r.assisted}))
  const dueExams=retries.filter(x=>x.id!=null&&x.due<=date())
  const routes={}
  for(const [id,keys] of Object.entries(units)){
   const parent=id.split('-').slice(0,2).join('-')
   for(const unit of [id,parent])routes[unit]=[...(routes[unit]||[]),...keys.filter(k=>active.some(t=>t.k===k))]
  }
  const next=[]
  if(dueExams.length)next.push({type:'retry',id:dueExams[0].id,key:dueExams[0].key,label:dueExams[0].label,reason:'上次答错或借助了提示，今天先独立重做。'})
  if(due.length)next.push({type:'recall',k:due[0].k,label:due[0].name,reason:due[0].last?.detail?.high?'上次很有把握却选错了，先说出判断依据。':'已到复习日，先闭卷回忆，再核对要点。'})
  const slot=calendar.todayPlan?.items.find(t=>!t.done&&t.kind!=='休息')
  if(slot)next.push({type:'slot',slot,label:slot.title||catalog[slot.id]?.label||slot.kind,reason:'今天日程中尚未完成的第一项。'+(slot.goal||'')})
  if(!next.length)next.push({type:'plan',label:'安排下一次学习',reason:'从可用时间、备考阶段和最近一次困难开始。'})
  const scored=recent.filter(x=>!x.assisted&&x.correct!=null)
  return {next,waiting,paused:desk.paused,routes,dueKs:due.map(t=>t.k),dueExams:dueExams.length,retries,
   exams:{attempts:recent.length,independent:scored.length,right:scored.filter(x=>x.correct).length,missing:retries.filter(x=>x.id==null).length},
   sources:bankSummary.sources.map(x=>x.name)}
 }
 return {record,summary,untried}
}
