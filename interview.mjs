import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'

let questions
const bank=()=>questions??=JSON.parse(readFileSync(new URL('./ios/Sources/StudyCore/InterviewBank.json',import.meta.url),'utf8'))
const clean=value=>typeof value==='string'?value.trim():''
const groups=['自我介绍','专业问答','英语口语','科研经历','综合素质']
const seconds=value=>Number.isSafeInteger(value)&&value>=0?Math.min(value,86400):0
const elapsed=(session,p)=>Math.max(session.elapsed,seconds(p.elapsed))

function draw(title,focus,custom,recent){
 if(title==='自拟题'){
  const text=clean(custom)
  if(!text||text.length>500)throw Error('请输入 500 字以内的题目')
  return [{text,group:title,seconds:120,points:['先正面回应问题','举出具体证据或例子','说明适用条件和局限'],followUp:'刚才的回答中，哪一处最需要补充证据？请具体说明。'}]
 }
 return (title==='模拟面试'?groups.slice(0,3):[title]).map(group=>{
  if(!groups.includes(group))throw Error('请选择练习类型')
  const pool=bank().filter(q=>q.group===group).map(q=>({...q,text:q.text.replace('{方向}',()=>focus||'报考专业')}))
  const fresh=pool.filter(q=>!recent.has(q.text)),list=fresh.length?fresh:pool
  return list[Math.floor(Math.random()*list.length)]
 })
}

export function parseInterviewFeedback(raw){
 try{
  const result=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1))
  const parsed={}
  for(const [key,max] of Object.entries({keep:400,improve:600,followUp:240})){
   const text=clean(result[key])
   if(!text||text.length>max)throw Error()
   parsed[key]=text
  }
  return parsed
 }catch{throw Error('点评格式不完整，可以重试或继续自评')}
}

export function createInterview({db,critique}){
 db.exec('CREATE TABLE IF NOT EXISTS interview_sessions(id TEXT PRIMARY KEY,finished INTEGER NOT NULL,data TEXT NOT NULL)')
 const read=()=>db.prepare('SELECT data FROM interview_sessions WHERE finished=0').get()
 const current=()=>JSON.parse(read()?.data||'null')
 const history=()=>db.prepare('SELECT data FROM interview_sessions WHERE finished>0 ORDER BY finished DESC,rowid DESC LIMIT 20').all().map(row=>JSON.parse(row.data))
 const save=(s,done=false)=>db.prepare('INSERT OR REPLACE INTO interview_sessions VALUES(?,?,?)').run(s.id,done?s.date:0,JSON.stringify(s))
 const inFlight=new Set()
 const snapshot=(s,report=null)=>({
  active:s?{id:s.id,title:s.title,focus:s.focus,step:s.completed.length,total:s.questions.length,
   draft:s.draft,elapsed:s.elapsed,review:s.review,question:s.questions[s.completed.length]}:null,
  history:history().map(({id,title,date,focus,completed})=>({id,title,date,focus,count:completed.length,retry:completed.filter(t=>t.retry).length})),
  report,groups
 })
 const getReport=id=>{
  const record=history().find(r=>r.id===id)
  if(!record)throw Error('找不到这场复盘')
  return record
 }
 return async function handle(p){
  const s=current()
  if(p.op==='load')return snapshot(s)
  if(p.op==='report')return snapshot(s,getReport(p.id))
  if(p.op==='remove'){
   db.prepare('DELETE FROM interview_sessions WHERE id=? AND finished>0').run(p.id)
   return snapshot(s)
  }
  if(p.op==='start'||p.op==='restart'){
   if(s)throw Error('请先完成当前练习')
   const last=p.op==='restart'?getReport(p.id):null
   const title=last?'重练':p.title,focus=last?last.focus:clean(p.focus)
   if(focus.length>80)throw Error('方向最多 80 字')
   const marked=last?.completed.filter(t=>t.retry)
   const recent=new Set(history().slice(0,3).flatMap(r=>r.questions.map(q=>q.text)))
   const questions=last?(marked.length?marked:last.completed).map(t=>t.question):draw(title,focus,p.custom,recent)
   const next={id:randomUUID(),title,focus,questions,completed:[],draft:'',elapsed:0,review:null}
   save(next)
   return snapshot(next)
  }
  if(!s||s.id!==p.id||s.completed.length!==p.step)throw Error('本场练习已变化，请重新打开复试')
  if(p.op==='discard'){
   db.prepare('DELETE FROM interview_sessions WHERE id=? AND finished=0').run(s.id)
   return snapshot(null)
  }
  const question=s.questions[p.step]
  if(p.op==='draft'||p.op==='submit'){
   if(s.review)throw Error('当前题已提交')
   if(typeof p.answer!=='string'||p.answer.length>2000)throw Error('作答最多 2000 字')
   s.elapsed=elapsed(s,p)
   if(p.op==='draft'){
    s.draft=p.answer
    save(s)
    return {saved:true}
   }
   if(!clean(p.answer))throw Error('请先填写作答')
   s.review={question,answer:clean(p.answer),elapsed:s.elapsed,retry:false}
   s.draft=''
   save(s)
   return snapshot(s)
  }
  if(!s.review)throw Error('请先完成作答')
  if(p.op==='critique'){
   if(s.review.feedback)return snapshot(s)
   if(inFlight.has(s.id))throw Error('正在点评，请稍候')
   inFlight.add(s.id)
   try{
    const raw=await critique({方向:s.focus,类型:question.group,问题:question.text,作答:s.review.answer})
    const fresh=current()
    if(fresh?.id!==s.id||fresh.completed.length!==p.step||!fresh.review)throw Error('练习已切换，未写入旧点评')
    fresh.review.feedback=parseInterviewFeedback(raw)
    save(fresh)
    return snapshot(fresh)
   }finally{inFlight.delete(s.id)}
  }
  if(p.op==='mark'){
   s.review.retry=p.retry===true
   save(s)
   return {saved:true}
  }
  if(p.op!=='advance')throw Error('不支持的复试操作')
  if(p.follow){
   if(!question.followUp)throw Error('每道题只追问一次')
   s.questions.splice(p.step+1,0,{group:question.group,seconds:60,text:s.review.feedback?.followUp||question.followUp,
    points:['直接回应追问','补充具体依据','解释它与上一答的关系'],followUp:''})
  }
  s.review.retry=p.retry===true
  s.completed.push(s.review)
  s.review=null
  s.elapsed=0
  const done=s.completed.length===s.questions.length
  if(done)s.date=Date.now()
  save(s,done)
  if(!done)return snapshot(s)
  db.exec('DELETE FROM interview_sessions WHERE finished>0 AND id NOT IN (SELECT id FROM interview_sessions ORDER BY finished DESC,rowid DESC LIMIT 20)')
  return snapshot(null,s)
 }
}
