import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {startSupport} from './teaching.mjs'
import {matchOldPapers} from './reentry.mjs'

assert.equal(startSupport('请讲讲工作记忆'),null)
assert.equal(startSupport('我不敢做题，怕又错',{focus:{}}).offer,true)
assert.equal(startSupport('我怕做错，今天想休息',{focus:{}}).offer,false)
assert.equal(startSupport('我怕做错题',{paused:true,focus:{}}).offer,false)
assert.equal(startSupport('我怕做错，帮我安排明天的计划',{focus:{}}).brief,false)
assert.equal(startSupport('我怕做错，讲讲工作记忆',{focus:{}}).offer,false)
assert.equal(startSupport('今天不想练了',{focus:{}}).brief,true)
assert.equal(startSupport('这道题我无从下手',{focus:{},exercise:true}).offer,false)
assert.match(startSupport('给个提示',{exercise:true}).instruction,/第一步/)

const home=mkdtempSync(join(tmpdir(),'yanpi-return-'))
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PI312_HOME:home,NO_OPEN:'1',PORT:'0'},stdio:['ignore','pipe','inherit']})
const origin=(await once(server.stdout,'data'))[0].toString().trim()
const token=(await (await fetch(origin)).text()).match(/name="token" content="([^"]+)/)[1]
const db=new DatabaseSync(join(home,'study.sqlite'))
const run=(sql,...values)=>db.prepare(sql).run(...values)
const one=(sql,...values)=>db.prepare(sql).get(...values)
async function post(path,body={}){
 const r=await fetch(origin+'/'+path,{method:'POST',headers:{origin,'x-study':token},body:JSON.stringify(body)})
 const value=await r.json()
 if(!r.ok)throw Error(value.error)
 return value
}
const state=()=>post('state')
const focus=async()=>(await state()).learning.reentry
const step=(ref,op,values={})=>post('reentry',{ref,day,op,...values})
// Move only the fixture's records across midnight, leaving the host clock alone.
const age=(past='2000-01-01')=>{
 run("update events set day=?,due=? where day=?",past,past,day)
 run("update mistake_book set due_day=? where due_day>?",past,day)
 run("update exam_evidence set day=?,due=? where day=?",past,past,day)
 run("update practice_log set day=?,due=? where day=?",past,past,day)
 run("update reentry_days set day=? where day=?",past,day)
}
const day=(await state()).today
const todayPractice=async()=>(await state()).calendar.practiceDays.at(-1)
async function checkTutor(ref){
 const calls=[]
 const mock=createServer(async(req,res)=>{
  let body=''
  for await(const part of req)body+=part
  calls.push(JSON.parse(body))
  res.writeHead(200,{'content-type':'text/event-stream'})
  for(const [delta,finish_reason] of [[{role:'assistant',content:'模拟回应，仅用于历史隔离验证'},null],[{},'stop']]){
   res.write('data: '+JSON.stringify({id:'t',object:'chat.completion.chunk',model:'mock-agent',choices:[{index:0,delta,finish_reason}]})+'\n\n')
  }
  res.end('data: [DONE]\n\n')
 })
 mock.listen(0,'127.0.0.1')
 await once(mock,'listening')
 let sessionId
 async function chat(message,uiContext){
  const before=calls.length
  const r=await fetch(origin+'/harness/stream',{method:'POST',headers:{origin,'x-study':token,'content-type':'application/json'},
   body:JSON.stringify({message,sessionId,key:'mock-key',model:'mock-agent',baseUrl:'http://127.0.0.1:'+mock.address().port,uiContext})})
  const data=await r.text()
  assert.match(data,/event: done/)
  sessionId=JSON.parse(data.match(/event: session\ndata: (.*)/)[1]).session.id
  assert.equal(calls.length,before+1,'no second request to update memory')
  const payload=calls.at(-1)
  assert(!payload.tools?.length)
  const input=JSON.stringify(payload.messages)
  assert(!/模拟回应|HARNESS_MEMORY_PROTOCOL/.test(input))
  if(uiContext?.review){
   assert(input.length<1300)
   assert.match(input,/两个环境就是两组/)
   assert(!/阶段|同考点待复查|最近对话/.test(input))
  }else{
   assert(input.length<850)
   assert(!/两个环境就是两组|被试内设计/.test(input))
  }
  return data
 }
 try{
  assert.match(await chat('我怕又做错了，不敢动笔'),/event: reentry_offer/)
  assert.doesNotMatch(await chat('我怕做错，今天想休息'),/event: reentry_offer/)
  assert.equal((await step(ref,'open')).assisted,false)
  await chat('给我一个提示',{canvas:'quiz',hintBody:'只看眼前的条件',reentryRef:ref})
  assert.match(JSON.stringify(calls.at(-1).messages),/只看眼前的条件/)
  assert.equal((await step(ref,'open')).assisted,true)
  assert.equal((await state()).total,1)
  await chat('帮我看看错题 #1，我在哪一步想偏了？',{canvas:'mistakes',teach:'question',review:{kind:'mistake',id:1,single:true}})
  console.log('模拟接口四次请求的 messages 字符数',calls.map(c=>JSON.stringify(c.messages).length))
 }finally{mock.close()}
}
try{
 assert.equal(await focus(),undefined)
 await post('attempt',{k:0,q:0,pick:1,conf:2,reason:'两个环境就是两组？'})
 assert.deepEqual(await todayPractice(),{day,right:0,miss:1,help:0,recovered:0})
 assert.equal(await focus(),undefined)
 age()
 const a=await focus()
 assert.equal(a.ref,'builtin:1')
 assert.equal(a.solo,1)
 assert.equal(a.right,0)
 assert(!a.label.includes('被试内'))
 await post('study',{kind:'plan',minutes:25,energy:1,pause:true})
 assert.equal(await focus(),undefined)
 await post('study',{kind:'plan',minutes:25,energy:1,pause:false})
 assert.equal((await state()).learning.next[0].type,'reentry')
 await assert.rejects(step('builtin:3','open'),/变化/)
 await assert.rejects(post('attempt',{k:0,q:0,pick:0,conf:2,exact:true}),/已更新/)
 await checkTutor(a.ref)
 const first=await step(a.ref,'open')
 assert(!('answer' in first||'explanation' in first))
 await step(a.ref,'stop',{note:'同一个人经历了两种环境'})
 assert.equal(await focus(),undefined)
 assert.equal((await state()).total,1)
 age('2000-01-02')
 assert.equal((await focus()).resume,true)
 assert(!JSON.stringify((await state()).learning).includes('同一个人经历了两种环境'))
 await step(a.ref,'open')
 assert.match((await step(a.ref,'support',{previous:true})).clue,/同一个人/)
 assert.equal((await step(a.ref,'open')).assisted,true)
 const helped=await step(a.ref,'answer',{pick:'A',assisted:false})
 assert(helped.correct&&helped.assisted)
 assert.deepEqual(await todayPractice(),{day,right:0,miss:0,help:1,recovered:0})
 assert.equal((await state()).events[0].hint,1)
 await assert.rejects(step(a.ref,'answer',{pick:'A'}),/变化/)
 age('2000-01-03')
 const b=await focus()
 assert(b.withdraw)
 assert.equal(b.solo,1)
 assert.equal((await step(b.ref,'open')).assisted,false)
 const retried=await step(b.ref,'answer',{pick:'A'})
 assert(retried.correct&&!retried.assisted)
 assert.deepEqual(await todayPractice(),{day,right:1,miss:0,help:0,recovered:1})
 age('2000-01-04')
 assert.equal(await focus(),undefined)
 assert.equal((await state()).mistakes.stats.active,1,'repeating an item is not a transfer check')

 const row=(i,key)=>[i,'实验心理学','单选','导入练习 '+i,'甲','乙','丙','丁',key,'核对依据'].join('\t')
 await post('paper-import',{sourceName:'练习卷',rows:['A','A','A','A','A','','A'].map((k,i)=>row(i+1,k)).join('\n')})
 const qs=await post('questions')
 let request=0
 async function answer(i,pick,assisted=false){
  const {id,key}=qs[i-1]
  return post('exam-attempt',{id,key,pick,assisted,request:String(++request)})
 }
 await answer(1,'A');await answer(1,'A');await answer(1,'B') // above 50%
 for(let j=0;j<4;j++)await answer(2,'C') // more than three
 await answer(3,'B',true) // no independent attempts
 await answer(4,'A');await answer(4,'B') // exactly 50%
 await answer(5,'B');await answer(5,'A') // already self-corrected
 await answer(6,'B') // no answer key
 await answer(7,'B')
 for(let j=0;j<61;j++)await answer(6,'B') // the selected question falls outside the recent sample
 assert.deepEqual(await todayPractice(),{day,right:4,miss:8,help:1,recovered:0})
 age('2000-01-05')
 run("update mistake_book set fingerprint='qbank:7' where source_label='练习卷 #7'")
 run('update exam_questions set id=7001 where id=?',qs[6].id)
 const matchOld=()=>matchOldPapers((sql,...args)=>db.prepare(sql).all(...args),run)
 run("update exam_questions set answer='C' where id=7001")
 matchOld()
 assert.equal(one("select fingerprint from mistake_book where source_label='练习卷 #7'").fingerprint,'qbank:7')
 run("update exam_questions set answer='A' where id=7001")
 matchOld()
 assert.equal(one("select fingerprint from mistake_book where source_label='练习卷 #7'").fingerprint,'qbank:'+qs[6].key)
 const exam=await focus()
 assert.equal(exam.route.questionId,7001)
 assert.equal(exam.right,0)
 run("update mistake_book set status='mastered' where source_label='练习卷 #7'")
 assert.equal((await focus()).route.questionId,qs[3].id)
 run("update mistake_book set status='active' where source_label='练习卷 #7'")
 await step(exam.ref,'skip')
 assert.equal(await focus(),undefined)
 age('2000-01-06')
 const next=await focus()
 assert.equal(next.route.questionId,qs[3].id)
 assert.equal(next.right,1)
 await step(next.ref,'open')
 assert((await step(next.ref,'answer',{pick:'A'})).correct)
 assert.deepEqual(await todayPractice(),{day,right:1,miss:0,help:0,recovered:1})
 age('2000-01-07')
 const other=await focus()
 await step(other.ref,'open')
 run('update exam_questions set answer=? where id=?','C',7001)
 await assert.rejects(step(other.ref,'answer',{pick:'C'}),/变化/)
 assert.equal(await focus(),undefined)

 run("insert into drills values('test','模拟练习',?,'BC 核对解析','素材',?)",'多选练习\nA. 甲\nB. 乙\nC. 丙\nD. 丁','{"multi":true}')
 await post('drills',{id:'test',op:'answer',request:'sim',pick:'AB'})
 age('2000-01-08')
 const drill=await focus()
 assert.equal(drill.route.kind,'drill')
 const simulation=await step(drill.ref,'open')
 assert.equal(simulation.multi,true)
 assert.equal(simulation.options.length,4)
 assert(!JSON.stringify(simulation).includes('核对解析'))
 await assert.rejects(step(drill.ref,'answer',{pick:'C'}),/多选题/)
 const done=await step(drill.ref,'answer',{pick:'BC'})
 assert.equal(done.correct,true)
 assert.deepEqual(await todayPractice(),{day,right:1,miss:0,help:0,recovered:1})
 assert.equal(one("select count(*) n from practice_log where question='test'").n,2)
 console.log('三类原题选取、低频低正确率、暂停与留步、跨日撤提示、题库变化与重复提交检查通过')
}finally{
 db.close()
 server.kill()
}
