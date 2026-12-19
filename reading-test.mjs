import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {readingPriorities,createReadingRoom,readingTurn,citedReading} from './shiye.mjs'
import {drills} from './drills.mjs'
import {checkPlan} from './calendar.mjs'

const dir=mkdtempSync(join(tmpdir(),'yanpi-reading-'))
const db=new DatabaseSync(':memory:')
const all=(sql,...args)=>db.prepare(sql).all(...args)
const run=(sql,...args)=>db.prepare(sql).run(...args)
const date=()=>'2026-12-18'
try{
 db.exec('create table sources(id integer primary key,name,loc,body)')
 const first='甲'.repeat(720)+'乙'.repeat(80)
 const insert=(loc,body)=>run('insert into sources(name,loc,body) values(?,?,?)','讲义.pdf',loc,body)
 insert('PDF 第 1 页 · 片段 1',first)
 insert('PDF 第 1 页 · 片段 2',first.slice(-80)+'内容')
 insert('PDF 第 2 页 · 片段 1','第二页证据')
 const original={id:'sample',starred:1,folder:'普心',tags:'练习',
  record:{platform:'zhihu',id:'23',url:'https://www.zhihu.com/question/12/answer/23',title:'记忆',body:'\n📚工作记忆\n加工信息',images:['https://example.org/img']},
  notes:[{start:2,quote:'工作记忆',comment:'私人标注'}]}
 const topics=()=>[{k:1001,name:'概念',markdown:'## 核心要点\n正文\n## 个人笔记\n私人口诀'},
  {k:1002,name:'补充',markdown:'只用开头\n## 我的笔记与口诀\n私人口诀',answer:'私人口诀'}]
 const room=createReadingRoom({dir,date,all,topics,remote:async()=>[original]})
 const api=(op,p={})=>room.handle({op,...p})
 const lib=await api('library')
 assert(!JSON.stringify(lib).includes('私人'))
 const {id}=await api('pull',{key:lib.rows[0].id})
 const doc=await api('read',{id})
 assert.equal(doc.body,original.record.body)
 assert.deepEqual(doc.highlights,[{start:3,end:7}])
 assert.equal(doc.starred,true)
 assert.deepEqual(doc.images,original.record.images)
 await assert.rejects(api('import',{card:original.record}),/已收藏/)
 await assert.rejects(api('save',{title:'错误',url:'javascript:alert(1)'}),/HTTP/)
 await assert.rejects(api('note',{id,version:doc.version,start:2,quote:'工作记忆'}),/正文已更新/)
 await api('note',{id,version:doc.version,start:8,quote:'加工信息',comment:'私人问题'})
 assert.throws(()=>room.excerpts([doc],'记忆'),/已修改/)
 const updated=await api('read',{id})
 assert.equal(updated.highlights.length,2)
 assert.match(updated.notes,/私人标注/)
 await api('save',{title:'其他收藏',body:'未选正文'})
 const link=await api('save',{title:'占位',url:'https://example.org/a'})
 assert.throws(()=>room.excerpts([link],'问'),/仅有链接/)
 const {rows}=await api('list')
 const file=rows.find(r=>r.title==='讲义.pdf')
 assert.equal((await api('read',file)).body,first+'内容\n\n第二页证据')
 const scope=room.excerpts([{id},file,{id:'kb:1001'},{id:'kb:1002'}],'记忆')
 const prompt=readingTurn(scope,'提问')
 assert.match(prompt,/第二页证据/)
 assert.match(prompt,/只用开头/)
 assert.doesNotMatch(prompt,/私人|未选正文|example\.org/)
 const cited=citedReading(scope,'原文[1]，重复[1]，无效[99]')
 assert.equal(cited.refs.length,1)
 assert.deepEqual(cited.invalid,[99])
 const prev=[{role:'user',content:'原问题',reading:{key:scope.key}},{role:'assistant',content:'上次回复[1]',reading:cited}]
 assert.match(readingTurn(scope,'追问',prev),/上次回复/)
 const selection=[{id,version:updated.version,range:{start:3,end:7}}]
 const part=room.excerpts(selection,'判断')
 assert.equal(part.citations[0].quote,'工作记忆')
 assert.doesNotMatch(readingTurn(part,'提问',prev),/上次回复|加工信息/)
 assert.throws(()=>room.excerpts(Array(7).fill({id}),'提问'),/6/)
 const service=drills({readingRoom:room,db,all,run,date,searchAll:()=>assert.fail(),searchWeb:()=>assert.fail()})
 const preview=await service.handle({op:'preview',readingSelection:selection,track:'politics',useWeb:true,text:'判断',quote:'其他材料'},{list:[]})
 assert.deepEqual(preview.refs.map(r=>r.body),['工作记忆'])
 assert.equal(preview.meta.useWeb,false)
 // No self-reported mastery, unrelated files or private notes in suggested evidence.
 const target={k:0,name:'工作记忆',subject:'普心',answer:'暂时保持与加工',level:'L2',count:1,due:date(),vault:'major'}
 const error={id:9,topicK:0,status:'active',wrongCount:2,highConf:true,stem:'判断要用哪个条件？',options:['保持','加工'],myAnswer:'A',reason:'只看容量',rightAnswer:'参考答案保密',analysis:'解析保密'}
 const unused={...target,k:3,count:0}
 const candidates={list:[unused,{...target,k:1,archived:true},{...target,k:2},target]}
 const wrongByK=new Map([[0,{n:1,errors:2,high:1,due:date()}]])
 const picks=readingPriorities(candidates,wrongByK,date())
 assert.deepEqual(picks.map(p=>p.k),[0,2])
 assert.deepEqual(readingPriorities({...candidates,paused:true},wrongByK,date()),[])
 const linked=createReadingRoom({dir,date,all,topics:()=>[target],mistakes:{getById:i=>i===9?error:null,list:()=>[error]}})
 insert('PDF 第 3 页 · 片段 1','工作记忆的加工环节')
 const pack=await linked.handle({op:'focus',k:0})
 assert.deepEqual(pack.sources.map(r=>r.platform),['知识点','学生作答，不能作为标准答案','zhihu','导入资料'])
 assert.doesNotMatch(JSON.stringify(pack),/保密|私人|未选正文/)
 await assert.rejects(linked.handle({op:'focus',k:0,wrongId:10}),/关联/)
 const scoped=linked.excerpts(pack.sources,'加工')
 assert.match(readingTurn(scoped,'判断'),/只看容量/)
 assert.doesNotMatch(readingTurn(scoped,'判断'),/保密|私人|未选正文/)
 assert.match(scoped.citations.at(-1).loc,/第 3 页/)
 for(const part of scoped.citations){
  const d=await linked.handle({op:'read',id:part.id})
  assert.equal(d.body.slice(part.start,part.start+part.quote.length),part.quote)
 }
 assert.doesNotMatch(readingTurn(linked.excerpts(pack.sources.filter(s=>s.id!=='mistake:9'),'判断'),'研读'),/只看容量/)
 const params={op:'preview',track:'major',k:0,readingK:0,text:'研读复测',readingSelection:[{id:'kb:0',version:pack.sources[0].version}]}
 const checks=drills({readingRoom:linked,db,all,run,date,searchAll:()=>assert.fail()})
 const ready=await checks.handle(params,{list:[target]})
 assert.equal(ready.meta.topicK,0)
 assert.equal((await checks.handle({...params,readingSelection:pack.sources},{list:[target]})).meta.topicK,undefined)
 const slot={kind:'做题',title:'研读复测 · 工作记忆',min:10,readingK:0}
 const plan=checkPlan({start:540,budget:30,items:[slot,{...slot,kind:'休息'}]})
 assert.equal(plan.items[0].readingK,0)
 assert(!('readingK' in plan.items[1]))
 const path=join(dir,'拾页',updated.file),raw=readFileSync(path,'utf8')
 writeFileSync(path,raw.replace('加工信息','改变信息'))
 await assert.rejects(api('save',{id,version:updated.version,body:'覆盖'}),/外部修改/)
 assert.match((await api('read',{id})).body,/改变信息/)
 writeFileSync(path,raw.replace('<!-- shiye:annotations -->',''))
 assert.equal((await api('list')).errors.length,1)
 assert.throws(()=>room.excerpts([{id}],'提问'),/已移动/)
 console.log('拾页导入、划线、文件冲突、资料隔离、引用、追问和限定命题通过')
}finally{
 db.close()
 rmSync(dir,{recursive:true,force:true})
}
