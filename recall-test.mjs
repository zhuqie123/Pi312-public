import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createMistakeBook} from './mistakes.mjs'
import {createRecall} from './recall.mjs'
import {study} from './study.mjs'

function setup(t){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-05-01T04:00:00Z')})
 const date=(n=0)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
 const deps={db,date,run:(sql,...args)=>db.prepare(sql).run(...args),all:(sql,...args)=>db.prepare(sql).all(...args)}
 const book=study({...deps,names:['因素类型'],notes:['看每个被试经历了多少条件'],bank:[],cards:[]})
 const mistakes=createMistakeBook(deps)
 const restart=()=>createRecall({...deps,book,mistakes})
 let engine=restart()
 const call=p=>engine.handle(p,book.dashboard([]))
 const start=(scope,ref)=>call({op:'start',scope,ref})
 const act=(c,op,rating)=>call({op,ref:c.ref,version:c.version,rating})
 const rate=(c,rating)=>act(c,'rate',rating)
 return {date,book,mistakes,start,act,rate,summary:()=>call({op:'summary'}),
  wait:ms=>t.mock.timers.tick(ms),restart:()=>{engine=restart()}}
}

test('closed-book prompts conceal old keys, deduplicate linked errors, and leave scores alone',t=>{
 const {book,mistakes,start,act,rate,summary}=setup(t)
 book.action({kind:'markdown',k:0,body:'## 闭卷抽背\n\n什么是被试内设计？\n\n**参考要点：** 提前泄露\n\n## 核心要点\n\n同一人经历全部水平'})
 const m=mistakes.record({stem:'原题',topicK:0,rightAnswer:'原题参考',highConf:true})
 mistakes.record({stem:'第二题',topicK:0,rightAnswer:'B'})
 mistakes.record({stem:'无参考'})
 const other=mistakes.record({stem:'选择',rightAnswer:'B',options:['甲','乙']})
 assert.deepEqual(summary(),{due:2,weak:2,retryAt:0})
 const q=start('weak')
 assert.deepEqual(q.refs,['k0','m'+other.id])
 assert.equal(q.prompt,'什么是被试内设计？')
 assert(!JSON.stringify(q).includes('参考'))
 const key=act(q,'reveal')
 assert.equal(key.example.stem,'原题')
 assert.equal(key.answer,'同一人经历全部水平')
 rate(q,3)
 assert.throws(()=>rate(q,3))
 assert.equal(book.rows('review').length,1)
 assert.deepEqual({...mistakes.getById(m.id),merged:false},m)
 const next=start()
 assert.equal(act(next,'reveal').answer,'B · 乙')
 rate(next,2)
 assert.equal(summary().due,0)
 assert.equal(mistakes.stats().active,4)
 mistakes.record({stem:'原题',topicK:0})
 assert.equal(start('weak').ref,'k0')
})

test('a short retry survives restart and cannot inflate the daily grade or loop again',t=>{
 const {book,mistakes,start,act,rate,summary,date,wait,restart}=setup(t)
 mistakes.record({topicK:0,stem:'原题'})
 const first=rate(start(),1)
 assert.equal(first.retry,Date.now()+600000)
 restart()
 wait(599999)
 assert.equal(summary().due,0)
 assert.equal(start().retry,first.retry)
 wait(1)
 assert.equal(summary().due,1)
 const q=start()
 assert.equal(act(q,'reveal').grades[0].retry,0)
 assert.equal(rate(q,1).due,date(1))
 assert.equal(book.rows('review').length,1)
 wait(600000)
 assert.equal(summary().due,0)
 wait(86400000)
 assert.equal(start().ref,'k0')
})

test('hint flags persist, early practice does not advance scheduling, and archived cards drop out',t=>{
 const {start,act,rate,book,date,wait,restart}=setup(t)
 assert.equal(start().hasNew,true)
 let q=start('new')
 assert(act(q,'hint').hint)
 restart()
 q=start('new')
 assert(q.hint)
 assert.deepEqual(act(q,'reveal').grades.map(x=>x.rating),[1,2])
 assert.throws(()=>rate(q,3))
 assert.equal(rate(q,2).due,date(1))
 const early=start(null,'k0')
 assert.equal(early.practice,true)
 assert.deepEqual(act(early,'reveal').grades,[])
 assert.throws(()=>rate(early,3))
 wait(86400000)
 assert(!start().hint)
 book.action({kind:'mark',k:0,value:true})
 assert.equal(start().ref,undefined)
})

test('successive independent recalls use progressively wider intervals, with a shorter FSRS date allowed',t=>{
 const {start,act,rate,book,wait,date}=setup(t)
 let q=start('new')
 for(const max of [1,3,7,14,30,30]){
  const preview=act(q,'reveal').grades.at(-1)
  const result=rate(q,3)
  assert.equal(result.due,preview.due)
  assert.equal(result.due,book.dashboard([]).list[0].due)
  const days=(Date.parse(result.due)-Date.parse(date()))/86400000
  assert(days>=1&&days<=max)
  if(max<=3)assert.equal(days,max)
  wait(days*86400000)
  q=start()
  assert.equal(q.ref,'k0')
 }
 assert.equal(rate(q,2).due,date(1))
})

test('wrong cards outside the dashboard sample can lead a bounded round',t=>{
 const {start,mistakes,summary,rate}=setup(t)
 const late=mistakes.record({stem:'不易想起',rightAnswer:'甲',highConf:true})
 for(let i=0;i<125;i++)mistakes.record({stem:'其他'+i,rightAnswer:'乙',highConf:true})
 assert(!mistakes.stateSnapshot().items.some(x=>x.id===late.id))
 const q=start()
 assert.equal(summary().due,126)
 assert.equal(q.refs.length,5)
 assert.equal(q.ref,'m'+late.id)
 mistakes.update(late.id,{status:'mastered'})
 assert.throws(()=>rate(q,3))
 assert.equal(summary().due,125)
})
