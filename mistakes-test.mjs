import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {test} from 'node:test'
import {createMistakeBook} from './mistakes.mjs'

function setup(t){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const book=createMistakeBook({
  db,all:(sql,...args)=>db.prepare(sql).all(...args),
  run:(sql,...args)=>db.prepare(sql).run(...args),
  date:(offset=0)=>new Date(Date.UTC(2026,11,10+offset)).toISOString().slice(0,10)
 })
 return {book,browse:params=>book.handle({op:'browse',...params})}
}

test('browse counts and rows use the same subject, cause and status across the full book',t=>{
 const {book,browse}=setup(t)
 const english={subject:'英语一',cause:'审题陷阱'}
 const match=book.record({...english,stem:'倒装',dueDay:'2026-12-10'})
 book.record({...english,stem:'主谓一致',highConf:true})
 book.record({...english,stem:'条件句',cause:'概念混淆',dueDay:'2026-12-09'})
 const done=book.record({...english,stem:'介词',highConf:true})
 book.update(done.id,{status:'mastered'})
 for(let i=0;i<140;i++)book.record({subject:'统计学',stem:'题目 '+i,cause:english.cause,highConf:true,dueDay:'2026-12-10'})
 assert.equal(book.stateSnapshot().items.some(x=>x.id===match.id),false)
 for(const [status,stem] of Object.entries({due:'倒装',high:'主谓一致',mastered:'介词'})){
  const result=browse({vault:'foreign',cause:english.cause,status})
  assert.deepEqual({...result.counts},{active:2,due:1,high:1,mastered:1})
  assert.deepEqual(result.items.map(x=>x.stem),[stem])
 }
 assert.equal(browse({status:'due'}).counts.due,142)
 assert.throws(()=>browse({status:'unknown'}))
})

test('paging is stable, clamps bounds and opens the page containing a selected mistake',t=>{
 const {book,browse}=setup(t)
 const oldest=book.record({stem:'first'})
 for(let i=0;i<40;i++)book.record({stem:'other '+i})
 const first=browse({page:-1})
 const last=browse({focusId:oldest.id})
 assert.equal(first.page,1)
 assert.equal(first.items.length,20)
 assert.equal(last.page,3)
 assert.deepEqual(last,browse({page:999}))
 assert.deepEqual(last.items.map(x=>x.id),[oldest.id])
 const all=[...first.items,...browse({page:2}).items,...last.items]
 assert.equal(new Set(all.map(x=>x.id)).size,41)
})

test('a self-check reschedules without changing the previous grade or pass streak',t=>{
 const {book,browse}=setup(t)
 const m=book.record({stem:'区分两种设计'})
 const passed=book.review(m.id,{passed:true})
 book.update(m.id,{dueDay:'2026-12-09'})
 assert.equal(browse({status:'due'}).items[0].id,m.id)
 const {item}=book.handle({op:'update',id:m.id,dueDay:'2026-12-11'})
 assert.deepEqual(item,{...passed,dueDay:'2026-12-11'})
 assert.equal(browse({status:'due'}).items.length,0)
})
