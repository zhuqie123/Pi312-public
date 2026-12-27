import {createHash} from 'node:crypto'

// Spacing ceilings, not a universal forgetting rate. FSRS can bring a topic back earlier.
const intervals=[1,3,7,14,30]
const retryDelay=10*60*1000

function cleanPrompt(t){
 // Legacy Markdown cards sometimes include the key in the closed-book section.
 return t.prompt.split(/(?:^|\n|(?<=[？?]))\s*(?:\*\*)?(?:参考要点|参考答案|正确答案|答案|解析)\s*[：:]/u)[0].trim()
}
function clue(c){
 const cause=c.m?.cause
 if(cause==='概念混淆')return '想一想，哪一个条件变了，结论就会跟着变？'
 if(cause==='审题陷阱')return '先找限定范围、否定词和例外条件。'
 if(cause==='方法误用')return '先说清要解决什么问题，再检查方法的适用条件。'
 if(cause==='细节漏记')return '从适用对象、条件和例外里挑一个，先补上它。'
 const text=c.t?.answer.trim()||''
 const first=text.match(/^[\p{L}\p{N}]{2,}/u)?.[0]
 if(first&&text.length>=12)return '从「'+first.slice(0,2)+'……」接着说。'
 return '先想一个具体例子，再从例子里找出判断依据。'
}
function mistakeKey(m){
 const choice=m.rightAnswer.trim().toUpperCase()
 if(!/^[A-F]+$/.test(choice)||!m.options.length)return m.rightAnswer
 const labels=[...choice].map(ch=>m.options[ch.charCodeAt(0)-65])
 return labels.every(Boolean)?choice+' · '+labels.join('、'):m.rightAnswer
}

export function createRecall({db,all,run,date,book,mistakes,now=Date.now,onTopic=()=>{}}){
 db.exec(`CREATE TABLE IF NOT EXISTS recall_progress(
   ref TEXT PRIMARY KEY,rev INTEGER DEFAULT 0,step INTEGER DEFAULT 0,
   day TEXT DEFAULT '',due TEXT DEFAULT '',retry INTEGER DEFAULT 0,
   seen TEXT DEFAULT '{}',review_id INTEGER DEFAULT 0,assisted INTEGER DEFAULT 0)`)
 function queue(desk){
  const today=date(),time=now()
  const saved=new Map(all('select * from recall_progress').map(r=>[r.ref,r]))
  const topics=new Map(desk.list.filter(t=>!t.archived&&t.answer?.trim()&&t.prompt&&cleanPrompt(t)).map(t=>[t.k,t]))
  const grouped=new Map(),cards=[]
  function add(t,errors=[]){
   const ref=t?'k'+t.k:'m'+errors[0].id
   const prev=saved.get(ref)
   const seen=prev?JSON.parse(prev.seen):{}
   const changed=e=>e.wrong_count>(seen[e.id]||0)
   // Show a new lapse before repeatedly rehearsing an old example.
   errors.sort((a,b)=>+changed(b)-+changed(a)||b.high_conf-a.high_conf||a.wrong_count-b.wrong_count||b.id-a.id)
   const error=errors[0],fresh=!!error&&changed(error)
   const prior=prev?.day&&(!t||prev.review_id===t.last?.id)?prev:null
   const retry=fresh?0:prior?.retry||0
   const due=fresh?today:prior?.due||(t?.count?t.due:'')
   const ready=retry?retry<=time:!!due&&due<=today
   const weak=!!error||t?.last?.rating===1
   const high=error?.high_conf||t?.last?.detail?.high
   const reason=retry?'再想一次':high?'易错点 · 先想想判断依据':weak?'错题回顾':
     !due?'首次抽背':t?.last?.rating===2?'上次还不稳':'间隔复习'
   const score=(retry?100:0)+(weak?50:0)+(high?12:0)+(fresh?6:0)+
    (t?.last?.rating===1?5:0)+Math.max(0,6-(t?.count??error?.wrong_count??0))
   cards.push({ref,t,error,errors,prev,prior,fresh,retry,due,ready,weak,reason,score})
  }
  // Keep bulk reads small. Only the selected question needs its stem and answer.
  for(const e of all(`select id,topic_k,high_conf,wrong_count,length(trim(right_answer)) usable
      from mistake_book where status='active'`)){
   if(topics.has(e.topic_k)){
    if(!grouped.has(e.topic_k))grouped.set(e.topic_k,[])
    grouped.get(e.topic_k).push(e)
   }else if(e.topic_k==null&&e.usable)add(null,[e])
  }
  for(const t of topics.values())add(t,grouped.get(t.k))
  return cards
 }
 function summary(desk){
  const list=queue(desk),ready=list.filter(c=>c.ready)
  const retryAt=list.reduce((at,c)=>!c.ready&&c.retry&&(!at||c.retry<at)?c.retry:at,0)
  return {due:ready.length,weak:ready.filter(c=>c.weak).length,retryAt}
 }
 function plan(c,rating){
  const today=date()
  const repeat=!!c.retry||c.prior?.day===today
  const step=rating===3&&!repeat?Math.min(intervals.length,(c.fresh?0:c.prior?.step||0)+1):0
  const limit=intervals[Math.max(0,step-1)]
  const retry=rating===1&&!repeat?now()+retryDelay:0
  const due=c.t&&!repeat?book.planReview(c.t.last,rating,limit).due:date(limit)
  return {step,limit,due,retry}
 }
 function handle(p,desk){
  if(p.op==='summary')return summary(desk)
  const list=queue(desk)
  const available=list.filter(c=>p.scope==='new'?!c.due:c.ready&&(p.scope!=='weak'||c.weak))
   .sort((a,b)=>b.score-a.score||a.due.localeCompare(b.due))
  const refs=p.ref?[p.ref]:available.slice(0,5).map(c=>c.ref)
  const c=list.find(x=>x.ref===refs[0])
  if(p.op==='start'&&!p.ref&&!c){
   const waiting=list.filter(x=>x.due&&!x.ready&&(p.scope!=='weak'||x.weak))
   return {next:waiting.map(x=>x.due).sort()[0],retry:waiting.filter(x=>x.retry).sort((a,b)=>a.retry-b.retry)[0]?.retry,
    hasNew:list.some(x=>!x.due),hasDue:list.some(x=>x.ready)}
  }
  if(!c)throw Error('这张卡片已变动，请重新开始抽背')
  const {ref,t,prev}=c
  const m=c.m=c.error?mistakes.getById(c.error.id):null
  const prompt=t?cleanPrompt(t):m.stem
  // Reject stale tabs after the source, linked mistakes or schedule changes.
  const version=createHash('sha256').update(JSON.stringify([date(),ref,prev?.rev||0,t?.last?.id,
   prompt,t?.answer,c.errors,m?.rightAnswer,m?.options,m?.analysis,m?.trapNote])).digest('hex')
  const practice=!!c.due&&!c.ready
  if(p.op==='start')return {refs,ref,version,practice,subject:t?.subject||m?.subject||'错题',
   prompt,options:t?[]:m.options,reason:practice?'提前练习':c.reason,
   hint:prev?.assisted?clue(c):'',weak:c.weak}
  if(p.version!==version)throw Error('复习记录已变化，请重新开始抽背')
  if(p.op==='hint'){
   if(!practice)run('insert into recall_progress(ref,assisted) values(?,1) on conflict(ref) do update set assisted=1',ref)
   return {hint:clue(c)}
  }
  const assisted=!!prev?.assisted||!!p.assisted
  if(p.op==='reveal'){
   const grades=practice?[]:(assisted?[1,2]:[1,2,3]).map(rating=>{
    const {due,retry}=plan(c,rating)
    return {rating,due,retry}
   })
   return {answer:t?t.answer:mistakeKey(m),grades,
    example:m?{stem:t?m.stem:'',answer:t?mistakeKey(m):'',analysis:m.trapNote||m.analysis}:null}
  }
  if(p.op!=='rate'||practice||![1,2,3].includes(p.rating)||assisted&&p.rating===3)throw Error('请按这次的回忆情况自评')
  const {due,retry,step,limit}=plan(c,p.rating)
  const seen=JSON.stringify(Object.fromEntries(c.errors.map(e=>[e.id,e.wrong_count])))
  let reviewId=t?.last?.id||0
  db.exec('begin immediate')
  try{
   // A ten-minute retry is rehearsal, never a second graded review.
   if(t&&!c.retry&&c.prior?.day!==date()){
    book.review(t.k,p.rating,2,{recall:true,self:true,hint:assisted,prompt,
     response:String(p.response||'').trim().slice(0,1000),high:!!m?.highConf&&p.rating===1},limit)
    reviewId=all('select last_insert_rowid() id')[0].id
   }
   run(`insert or replace into recall_progress(ref,rev,step,day,due,retry,seen,review_id,assisted)
        values(?,?,?,?,?,?,?,?,0)`,ref,(prev?.rev||0)+1,step,date(),due,retry,seen,reviewId)
   db.exec('commit')
  }catch(error){db.exec('rollback');throw error}
  if(t)onTopic(t.k)
  return {due,retry,rating:p.rating}
 }
 return {summary,handle}
}
