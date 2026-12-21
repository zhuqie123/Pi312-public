import {loadAttempt} from './teaching.mjs'
import {questionKey} from './learning.mjs'

// Old mistake entries used the import's row number. Only upgrade a verified
// match, so a later wrong answer updates the same entry after a reimport.
export function matchOldPapers(all,run){
 const old=all(`select id,fingerprint,source_label,stem,options_json,right_answer from mistake_book
  where source_kind='qbank' and length(fingerprint)<28`).filter(m=>/^qbank:\d+$/.test(m.fingerprint))
 if(!old.length)return
 const identity=(label,stem,options,answer)=>JSON.stringify([label,stem,options,answer])
 const index=new Map(old.map(m=>[identity(m.source_label,m.stem,m.options_json,m.right_answer),m.id]))
 for(const q of all('select source,qnum,qtype,stem,options,answer from exam_questions')){
  const options=JSON.parse(q.options).map(x=>x.trim().slice(0,300)).filter(Boolean).slice(0,6)
  const id=index.get(identity((q.source+' #'+q.qnum).trim().slice(0,80),q.stem.trim().slice(0,2400),JSON.stringify(options),q.answer))
  if(!id)continue
  const key=questionKey(q)
  run(`update or ignore mistake_book set fingerprint=? where id=? and length(fingerprint)<28
    and exists(select 1 from exam_evidence where fingerprint=? and correct=0)`,'qbank:'+key,id,key)
 }
}

// A single invitation, never an inferred personality trait. Only the original
// graders may change the student's review schedule or produce a score.
export function createReentry({db,all,run,date,bank}){
 db.exec(`CREATE TABLE IF NOT EXISTS reentry_days(
  day TEXT PRIMARY KEY, item TEXT NOT NULL, ref TEXT NOT NULL, action TEXT NOT NULL,
  assisted INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', attempt_id INTEGER
 );
 CREATE INDEX IF NOT EXISTS reentry_item ON reentry_days(item,day)`)
 matchOldPapers(all,run)
 const today=()=>all('select * from reentry_days where day=?',date())[0]
 const assisted=item=>!!all('select 1 from reentry_days where day=? and item=? and assisted=1',date(),item).length

 function recommend(progress,desk,events){
  if(desk.paused)return
  const day=date(),session=today()
  const topics=new Map(desk.list.map(t=>[t.k,t]))
  // Pausing changes the invitation only. Leave due dates and the full queue intact.
  const omit=item=>{
   progress.next=progress.next.filter(n=>!(
    n.type==='retry'&&item==='exam:'+n.key||
    n.type==='drill'&&item==='drill:'+n.id||
    n.type==='recall'&&item.startsWith('builtin:'+n.k+':')))
   if(!progress.next.length)progress.next.push({type:'plan',label:'看看今天的安排',reason:'今天可以按自己的节奏来。'})
  }
  if(session&&session.action!=='open'){omit(session.item);return}

  const active=all(`select fingerprint,source_kind,source_label,subject,topic_k,stem,due_day,cause
    from mistake_book where status='active' and source_kind in ('builtin','qbank','drill') and due_day<=?`,day)
  if(!active.length)return
  const wrong=new Map(active.map(m=>[m.fingerprint,m]))
  const past=new Map()
  for(const row of all('select item,day,action,length(note) hasNote from reentry_days where day<? order by day desc',day)){
   if(!past.has(row.item))past.set(row.item,row)
  }
  const choices=[]
  function consider(item,ref,stat,m,label,route){
   if(!m||stat.day>=day||stat.n>3||stat.solo<1||stat.right*2>stat.solo||stat.lastRight)return
   if(session&&(session.item!==item||session.ref!==ref))return
   const topic=topics.get(m.topic_k)
   if(topic?.archived||topic?.demoOnly)return
   if(desk.prefs?.subject&&desk.prefs.subject!=='全部'&&desk.prefs.subject!==m.subject)return
   const previous=past.get(item)
   const resume=previous?.action==='stop'&&!!previous.hasNote
   const withdraw=previous?.action==='guided'||!!stat.lastHelp
   const reason=resume?'上次你留了一句思路。先自己想想，想看时再打开。':
    withdraw?'上次用过提示。今天先自己找一个条件，卡住了再看。':
    '这题独立试过 '+stat.solo+' 次，上次没答对。今天可以只读题，不急着选。'
   choices.push({item,ref,label,reason,route,cause:m.cause,resume,withdraw,day:stat.day,solo:stat.solo,right:stat.right,
    lastSeen:previous?.day||stat.day,priority:resume?0:withdraw?1:2})
  }
  const built=new Map()
  for(const e of events){
   const item='builtin:'+e.k+':'+e.q
   const q=bank[e.k]?.[e.q]
   if(!q||!wrong.has(item))continue
   if(!built.has(item))built.set(item,{last:e,day:e.day,n:0,solo:0,right:0,lastHelp:e.hint})
   const s=built.get(item)
   s.n++
   if(!e.hint){
    if(!s.solo)s.lastRight=e.pick===q[2]
    s.solo++;s.right+=Number(e.pick===q[2])
   }
  }
  for(const [item,s] of built){
   const {k,q,id}=s.last
   if(s.last.due>day||wrong.get(item).stem!==bank[k][q][0].trim().slice(0,2400))continue
   consider(item,'builtin:'+id,s,wrong.get(item),topics.get(k)?.subject||"内置练习",{kind:'builtin',k,q,id})
  }
  function stats(table,key,where){
   // Only constant table and column names from below are used.
   return new Map(all(`select ${key} item,max(id) id,max(day) day,count(*) n,
    sum(not coalesce(assisted,0)) solo,sum(case when not coalesce(assisted,0) then correct else 0 end) as "right",
    max(case when not coalesce(assisted,0) then id else 0 end) lastSolo,
    max(case when not coalesce(assisted,0) and correct=1 then id else 0 end) lastPass
    from ${table} where correct is not null ${where} group by ${key} having count(*)<=3`).map(s=>
     [s.item,{...s,lastRight:s.lastSolo===s.lastPass,lastHelp:s.id!==s.lastSolo}]))
  }
  if(progress.retries.length){
   const papers=stats('exam_evidence','fingerprint','')
   for(const r of progress.retries){
    const s=papers.get(r.key)
    if(!s||!r.id||r.due>day)continue
    const m=wrong.get('qbank:'+r.key)
    consider('exam:'+r.key,'exam:'+s.id,s,m,'导入练习',{kind:'exam',id:s.id,questionId:r.id,key:r.key})
   }
  }
  if(progress.drills.length){
   const drills=stats('practice_log','question',"and kind='AI 模拟'")
   for(const r of progress.drills){
    const s=drills.get(r.id),item='drill:'+r.id
    if(!s||r.due>day)continue
    consider(item,'drill:'+s.id,s,wrong.get(item),'AI 模拟',{kind:'drill',id:s.id,questionId:r.id})
   }
  }
  // A saved start gets a chance to continue. Otherwise rotate the least
  // recently visited items, preferring lower independent accuracy and fewer tries.
  choices.sort((a,b)=>a.priority-b.priority||a.lastSeen.localeCompare(b.lastSeen)||
   a.right*b.solo-b.right*a.solo||a.solo-b.solo||a.item.localeCompare(b.item))
  const first=choices[0]
  if(first){
   omit(first.item)
   progress.reentry=first
   progress.next.unshift({type:'reentry',label:first.label+' · 回看一题',reason:first.reason})
  }
 }
 function readQuestion(f){
  const r=f.route
  const a=loadAttempt(r,all,{bank})
  if(!a)throw Error('题目已变化，请刷新后重试。')
  let {stem,options}=a,multi=a.type==='多选'
  if(r.kind==='exam'){
   // Review prompts may be clipped. Never truncate the question being answered.
   const paper=all('select stem,explanation from exam_questions where id=?',r.questionId)[0]
   stem=paper.stem
   a.explanation=paper.explanation
  }
  if(r.kind==='drill'){
   const d=all('select body,meta from drills where id=?',r.questionId)[0]
   const lines=d.body.trim().split('\n')
   const tail=lines.slice(-4)
   if(tail.length!==4||!tail.every((s,i)=>s.startsWith('ABCD'[i]+'. ')))throw Error('此题请从模拟题复测打开。')
   stem=lines.slice(0,-4).join('\n')
   options=tail.map(s=>s.slice(3))
   multi=!!JSON.parse(d.meta||'{}').multi
  }
  return {stem,options,multi,answer:a.answer,explanation:a.explanation}
 }

 async function handle(p,f,grade){
  if(!f||p.ref!==f.ref||p.day!==date())throw Error('今天的题目已变化，请刷新后再试。')
  const {route:r,item,ref}=f
  const day=date()
  const start=()=>run("insert or ignore into reentry_days(day,item,ref,action) values(?,?,?,'open')",day,item,ref)
  const note=String(p.note||'').trim().slice(0,180)
  if(p.op==='skip'||p.op==='stop'){
   start()
   run('update reentry_days set action=?,note=? where day=?',p.op,p.op==='stop'?note:'',day)
   return {saved:!!note&&p.op==='stop'}
  }
  const {stem,options,multi,answer,explanation}=readQuestion(f)
  if(p.op==='open'){
   start()
   return {stem,options,multi,assisted:assisted(item),ref,day,label:f.label,resume:f.resume,withdraw:f.withdraw}
  }
  if(today()?.action!=='open')throw Error('请先打开这道题。')
  if(p.op==='support'){
   const previous=f.resume&&all("select note from reentry_days where item=? and day<? order by day desc limit 1",item,day)[0]?.note
   const clue=p.previous&&previous?'你上次写下的是「'+previous+'」。这只是当时的想法，可以修改。':
    r.kind==='builtin'&&bank[r.k][r.q][4]||localCue(stem,f.cause,multi)
   run('update reentry_days set assisted=1 where day=?',day)
   return {clue}
  }
  if(p.op!=='answer')throw Error('操作无效。')
  const pick=String(p.pick||'')
  if(!pick||!multi&&pick.length!==1||[...pick].some(c=>!'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0,options.length).includes(c)))throw Error('请先选择答案。')
  const helped=assisted(item)||!!p.assisted
  const input={pick,assisted:helped,reason:note,request:'reentry:'+day+':'+ref}
  let result,correct,solution
  if(r.kind==='builtin'){
   result=await grade('/attempt',{...input,k:r.k,q:r.q,pick:'ABC'.indexOf(pick),hint:helped,conf:2,reason:note||'直接作答'},true)
   correct=result.ok
   solution='参考答案 '+answer+'\n'+explanation
  }else if(r.kind==='exam'){
   result=await grade('/exam-attempt',{...input,id:r.questionId,key:r.key})
   correct=!!result.correct
   solution='参考答案 '+answer+'\n'+explanation
  }else{
   result=await grade('/drills',{...input,op:'answer',id:r.questionId})
   correct=!!result.correct
   solution=result.solution
  }
  const id=result.attemptId||result.id
  const action=correct?(helped?'guided':'independent'):'miss'
  run('update reentry_days set action=?,assisted=?,attempt_id=? where day=?',action,+helped,id,day)
  return {correct,assisted:helped,solution,review:{kind:r.kind,id},due:result.due,withdraw:f.withdraw}
 }
 function markHint(ref){
  run("update reentry_days set assisted=1 where ref=? and day=? and action='open'",ref,date())
 }
 return {recommend,handle,assisted,markHint}
}

function localCue(stem,cause,multi){
 if(cause==='审题陷阱'||/不正确|不属于|除外|错误的是/.test(stem))return '用自己的话复述最后一句。它要找符合条件的，还是找例外？'
 if(cause==='概念混淆')return '先挑两个容易混的概念。各想一个成立时必须满足的条件，再回题干找证据。'
 if(/被试|组间|组内|前后测/.test(stem))return '只跟着一位参与者走一遍。他经历了哪些条件？'
 if(/均值|标准差|方差|概率|相关系数/.test(stem))return '先不套公式，写下要求的量和单位。题目给的哪个数字能直接用？'
 if(multi)return '先只检查一项。题干里能找到支持它的依据吗？其他项等会儿再看。'
 return '把题目改写成“已知＿＿，要判断＿＿”。先填你能确定的那一格。'
}
