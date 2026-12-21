import {loadAttempt} from './teaching.mjs'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {qbank} from './qbank.mjs'
import {createLearning,questionKey,units,practiceWindow} from './learning.mjs'
import {catalog} from './calendar.mjs'

// The visible chart spans a year boundary. An older miss can still explain a return.
{
 const dayAt=offset=>new Date(Date.UTC(2027,0,3+offset)).toISOString().slice(0,10)
 const {days,add}=practiceWindow(dayAt)
 assert.equal(days.length,14)
 assert.equal(days[0].day,'2026-12-21')
 add('repeat',dayAt(-60),false,0)
 add('repeat',dayAt(-9),true,1)
 add('repeat',dayAt(-8),true,0)
 assert.equal(days.at(-9).recovered,1)
 add('repeat',dayAt(-2),false,0)
 add('repeat',dayAt(-1),true,0)
 assert.equal(days.at(-9).recovered,0)
 assert.equal(days.at(-2).recovered,1)
 add('retry',dayAt(0),false,0)
 add('retry',dayAt(0),true,0)
 add('hint',dayAt(-2),false,0)
 add('hint',dayAt(0),true,1)
 add('hint',dayAt(0),true,0)
 add('ungraded',dayAt(0),null,0)
 add('future',dayAt(1),true,0)
 for(let i=0;i<70;i++)add('new'+i,dayAt(0),true,0)
 assert.deepEqual(days.at(-1),{day:'2027-01-03',right:72,miss:1,help:1,recovered:0})
 assert.equal(days.reduce((n,d)=>n+d.recovered,0),1)
}

const db=new DatabaseSync(':memory:')
const all=(sql,...args)=>db.prepare(sql).all(...args),run=(sql,...args)=>db.prepare(sql).run(...args)
let day=10
const date=(d=0)=>'2026-12-'+(day+d)
const qb=qbank({db,all})
const service=createLearning({db,all,run,date})
const insert=(id,answer)=>run('insert into exam_questions values(?,?,?,?,?,?,?,?,?,?,?)',id,'测试卷',1,'多选','实验心理学','测试题','["A","B","C","D"]',answer,'','','[]')
insert(1,'CA')
assert.equal(service.untried(3),null)
run("update exam_questions set kb_ks='[3]' where id=1")
assert.equal(service.untried(3).id,1)
const key=questionKey(qb.query()[0])
const save=(request,pick,id=1,assisted=false)=>service.record({id,key,pick,request,assisted,reason:'我的真题判断依据'})
const desk={list:[{k:3,count:0,due:date()},{k:4,count:1,due:date(),name:'测试复习'}]}
const summary=()=>service.summary(desk,{todayPlan:{items:[{kind:'背诵',id:'c0-6',done:false}]}},{sources:[]})
assert.deepEqual(summary().dueKs,[4])
assert.equal(summary().next[0].type,'recall')
assert.deepEqual(summary().routes['c0-6'],[3,4])
for(const id of Object.keys(units))assert(catalog[id])
assert.equal(save('a','B').correct,0)
assert.equal(save('a','B').correct,0)
assert.equal(summary().exams.attempts,1)
assert.equal(service.untried(3),null)
const attemptRef={kind:'exam',id:save('a','B').id}
assert.equal(loadAttempt(attemptRef,all).reason,'我的真题判断依据')
assert.equal(loadAttempt(attemptRef,all).pick,'B')
assert.equal(save('b','AC').pending,1)
assert.equal(summary().dueExams,0)
day++
assert.equal(summary().next[0].type,'retry')
run('update exam_questions set id=7 where id=1')
assert.equal(service.untried(3),null)
insert(1,'AB')
assert.throws(()=>save('c','B'),/更新/)
assert.equal(summary().retries[0].id,7)
assert.equal(save('d','AC',7,true).pending,1)
day++
assert.equal(save('e','AC',7).pending,0)
assert.equal(summary().retries.length,0)
insert(8,'')
const ungraded=qb.query({onlyId:8})[0]
assert.equal(service.record({id:8,key:questionKey(ungraded),pick:'AB',request:'f'}).correct,null)
assert.equal(summary().waiting.length,1)
assert.equal(summary().exams.independent,3)
assert.equal(summary().exams.right,2)

assert.equal(loadAttempt(attemptRef,all).pick,"B")
run("update exam_questions set stem='已经被替换的题干'")
assert.equal(loadAttempt(attemptRef,all),null)
db.close()
console.log('复测、到期、题库重建、未评分隔离、幂等写入、课程关联通过')
