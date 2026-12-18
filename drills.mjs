import {randomUUID} from 'node:crypto'
export function drills({db,all,run,date,tutor,searchAll,book}){
 db.exec(`CREATE TABLE IF NOT EXISTS drills(id TEXT PRIMARY KEY,scope TEXT,body TEXT,solution TEXT,refs TEXT);
 CREATE TABLE IF NOT EXISTS practice_log(id INTEGER PRIMARY KEY,day TEXT,kind TEXT,scope TEXT,question TEXT,pick TEXT,correct INTEGER,due TEXT,request TEXT UNIQUE);`)
 if(!all('pragma table_info(practice_log)').some(c=>c.name==='assisted'))db.exec('alter table practice_log add column assisted integer')
 const get=id=>all('select * from drills where id=?',id)[0]
 const publicQ=({id,scope,body,refs})=>({id,scope,body,refs})
 function materials({k,text='',quote=''},desk){
  const t=Number.isInteger(k)&&desk.list.find(x=>x.k===k&&!x.archived)
  const topic=String(text).trim().slice(0,300),excerpt=String(quote).trim().slice(0,1500)
  const scope=[t?.name,topic].filter(Boolean).join(' · ')||excerpt.slice(0,65)
  if(!scope)throw Error('请选择考点、输入范围或引用一段对话')
  const refs=[]
  if(t)refs.push({name:t.name,body:t.answer})
  if(excerpt)refs.push({name:'对话摘录（需核对）',body:excerpt})
  if(topic||!t)for(const r of searchAll(topic||excerpt))if(refs.length<3)refs.push({name:r.name+' · '+r.loc,body:r.body.slice(0,1500)})
  if(!refs.length)throw Error('本机没找到相关材料，请选择考点、导入讲义或引用有内容的对话')
  return {scope,refs}
 }
 async function handle(p,desk){
  if(p.op==='preview')return materials(p,desk)
  if(p.op==='create'){
   const {scope,refs}=materials(p,desk)
   if(JSON.stringify(refs)!==JSON.stringify(p.approved))throw Error('材料已变化，请重新核对')
   const key=p.key
   if(!key)throw Error('请先在模型设置填写密钥')
   const result=await tutor({context:{考点:scope},mode:'变式',question:'只考查 '+scope+'。材料不相关时返回证据不足。',refs,key,model:p.model,baseUrl:p.baseUrl})
   if(!result.solution)throw Error(result.answer?.includes('证据不足')?'材料不足，请补充或缩小出题范围':'题目未通过复核，请重新生成')
   const q={id:randomUUID(),scope,body:result.answer,refs:refs.map(r=>r.name).join(' / ')}
   run('insert into drills values(?,?,?,?,?)',q.id,scope,q.body,result.solution,q.refs)
   return q
  }
  if(p.op==='raw'){
   const q=all('select * from exam_questions where id=?',p.id)[0]
   if(!q||!['简答','综合'].includes(q.qtype)||!p.response?.trim())throw Error('请核对题目和作答')
   run('insert or ignore into practice_log(day,kind,scope,question,pick,request) values(?,?,?,?,?,?)',date(),'主观题',q.subject+' · '+q.source+' #'+q.qnum,q.stem,p.response.slice(0,5000),p.request)
   return {ok:true}
  }
  const q=get(p.id)
  if(!q)throw Error('没有找到这道题')
  if(p.op==='get')return publicQ(q)
  if(p.op!=='answer'||!/^[ABCD]$/.test(p.pick)||!p.request)throw Error('请选择一个答案')
  const last=all('select * from practice_log where question=? order by id desc limit 1',q.id)[0]
  const correct=+(q.solution[0]===p.pick)
  const due=last?.due>date()?last.due:correct&&!p.assisted?'':date(1)
  run('insert or ignore into practice_log(day,kind,scope,question,pick,correct,due,request,assisted) values(?,?,?,?,?,?,?,?,?)',date(),'AI 模拟',q.scope,q.id,p.pick,correct,due,p.request,+!!p.assisted)
  const r=all('select * from practice_log where request=?',p.request)[0]
  if(r.question!==q.id||r.pick!==p.pick)throw Error('作答记录冲突')
  return {solution:q.solution,assisted:!!r.assisted,correct:r.correct,due:r.due,pick:r.pick}
 }
 function annotate(calendar,learning,desk){
  const log=calendar.log={}, add=(day,label)=>{(log[day]??=[]).push(label)}
  const stats=calendar.activity
  for(const r of all('select day,k,json_extract(data,\'$.rating\') rating from records where kind=\'review\' and json_extract(data,\'$.detail.q\') is null')){
   add(r.day,(desk.list.find(t=>t.k===r.k)?.name||'考点')+' · '+['','再练','不稳','通过'][r.rating])
  }
  for(const r of all('select day,subject,source,qnum,correct,assisted from exam_evidence')){
   add(r.day,r.subject+' · '+r.source+' #'+r.qnum+' · '+(r.correct==null?'待核对':r.correct?'答对':'答错')+(r.assisted?'（有提示）':''))
  }
  for(const r of all('select day,kind,scope,correct,assisted from practice_log')){
   const a=stats[r.day]??={quiz:0,review:0}
   a.extra=(a.extra||0)+1
   add(r.day,r.kind+' · '+r.scope+' · '+(r.correct==null?'已交卷':r.correct?'答对':'答错')+(r.assisted?'（有提示）':''))
  }
  learning.drills=all("select question as id,scope,due from practice_log where id in (select max(id) from practice_log where kind='AI 模拟' group by question) and due<>'' order by due")
  calendar.reviews={}
  const schedule=(due,label,action)=>{
   const day=due<date()?date():due
   ;(calendar.reviews[day]??=[]).push([label,action])
  }
  for(const t of desk.list)if(!t.archived&&t.count)schedule(t.due,t.name,'train'+t.k)
  for(const r of learning.retries||[])schedule(r.due,r.subject+' · '+r.label,r.id?'path:retry:'+r.id:'')
  for(const r of learning.drills)schedule(r.due,'AI 模拟 · '+r.scope,'dr:retry:'+r.id)
  const first=learning.drills.find(r=>r.due<=date())
  if(first)learning.next.unshift({type:'drill',id:first.id,label:first.scope,reason:'这道模拟题已到复习日，请独立重做。'})
 }
 return {handle,annotate}
}
